<?php

namespace App\Http\Controllers\API\Concerns;

use App\Http\Controllers\API\NotificationController;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

trait ManagesRemittances
{
    abstract protected function remittanceModel(): string;
    abstract protected function computeTodayCollection(int $staffId): float;
    abstract protected function remittanceLabel(): string;   // 'Fuel' | 'Parking'
    abstract protected function staffRoute(): string;        // mobile route
    abstract protected function adminRoute(): string;        // web route

    /** Sum of APPROVED remittances only — pending never reduce the balance. */
    private function approvedTotal(int $staffId, string $date): float
    {
        $m = $this->remittanceModel();

        return round((float) $m::where('staff_id', $staffId)
            ->where('remittance_date', $date)
            ->where('status', 'approved')
            ->sum('remitted_amount'), 2);
    }

    // ─── Staff: status of today ───────────────────────────────────────────
    public function checkToday()
    {
        $m       = $this->remittanceModel();
        $staffId = (int) Auth::id();
        $today   = now()->toDateString();

        $rows = $m::where('staff_id', $staffId)
            ->where('remittance_date', $today)
            ->orderByDesc('id')
            ->get();

        $latest      = $rows->first();
        $pending     = $rows->firstWhere('status', 'pending');
        $approved    = $this->approvedTotal($staffId, $today);
        $actual      = $this->computeTodayCollection($staffId);
        $outstanding = round(max(0, $actual - $approved), 2);

        return response()->json([
            'exists'          => $rows->isNotEmpty(),
            'remittance'      => $latest,
            'pending'         => $pending,
            'has_pending'     => (bool) $pending,
            'approved_amount' => $approved,
            'outstanding'     => $outstanding,
            'today'           => $rows->values(),
        ]);
    }

    public function getTodaySalesTotal()
    {
        $staffId  = (int) Auth::id();
        $actual   = $this->computeTodayCollection($staffId);
        $approved = $this->approvedTotal($staffId, now()->toDateString());

        return response()->json([
            'actual_sales_amount' => $actual,
            'approved_amount'     => $approved,
            'outstanding'         => round(max(0, $actual - $approved), 2),
        ]);
    }

    // ─── Staff: submit (always PENDING) ───────────────────────────────────
    public function store(Request $request)
    {
        $request->validate(['remitted_amount' => 'required|numeric|min:0.01']);

        $m       = $this->remittanceModel();
        $staffId = (int) Auth::id();
        $today   = now()->toDateString();
        $amount  = round((float) $request->remitted_amount, 2);

        return DB::transaction(function () use ($m, $staffId, $today, $amount) {
            // serialize submissions per staff (prevents double submit)
            User::where('id', $staffId)->lockForUpdate()->first();

            $hasPending = $m::where('staff_id', $staffId)
                ->where('remittance_date', $today)
                ->where('status', 'pending')
                ->exists();

            if ($hasPending) {
                return response()->json([
                    'message' => 'You still have a remittance waiting for admin approval. Please wait for it first.',
                ], 422);
            }

            $actual      = $this->computeTodayCollection($staffId);
            $approved    = $this->approvedTotal($staffId, $today);
            $outstanding = round(max(0, $actual - $approved), 2);

            if ($outstanding <= 0.01) {
                return response()->json([
                    'message' => 'Nothing left to remit for today.',
                ], 422);
            }

            $remittance = $m::create([
                'staff_id'            => $staffId,
                'remittance_date'     => $today,
                'remitted_amount'     => $amount,
                'actual_sales_amount' => $outstanding,                 // what the system expected
                'difference'          => round($amount - $outstanding, 2), // + over, - short
                'status'              => 'pending',
            ]);

            $this->notifyAdmins($remittance);

            return response()->json([
                'message'    => 'Remittance submitted. Waiting for admin approval.',
                'remittance' => $remittance,
            ], 201);
        });
    }

    // ─── Admin: list / show ───────────────────────────────────────────────
    public function index(Request $request)
    {
        $m     = $this->remittanceModel();
        $query = $m::with(['staff', 'reviewer']);

        if ($request->filled('status') && in_array($request->status, ['pending', 'approved', 'rejected'])) {
            $query->where('status', $request->status);
        }
        if ($request->filled('staff_id'))  $query->where('staff_id', $request->staff_id);
        if ($request->filled('date_from')) $query->where('remittance_date', '>=', $request->date_from);
        if ($request->filled('date_to'))   $query->where('remittance_date', '<=', $request->date_to);

        return response()->json($query->orderByDesc('id')->get());
    }

    public function show($id)
    {
        $m = $this->remittanceModel();

        return response()->json($m::with(['staff', 'reviewer'])->findOrFail($id));
    }

    // ─── Admin: approve only (no reject anymore) ──────────────────────────
    public function update(Request $request, $id)
    {
        $user = $request->user();

        if (! $user || $user->role !== 'admin') {
            return response()->json(['message' => 'Only an administrator can review remittances.'], 403);
        }

        // Only "approved" is allowed. Rejecting no longer exists.
        $request->validate([
            'status' => 'nullable|in:approved',
        ]);

        $m          = $this->remittanceModel();
        $remittance = $m::findOrFail($id);

        if ($remittance->status !== 'pending') {
            return response()->json(['message' => 'This remittance has already been reviewed.'], 422);
        }

        $remittance->update([
            'status'        => 'approved',
            'reviewed_by'   => $user->id,
            'reviewed_at'   => now(),
            'reject_reason' => null,
        ]);

        $this->notifyStaff($remittance);

        return response()->json([
            'message'    => 'Remittance approved.',
            'remittance' => $remittance->fresh(['staff', 'reviewer']),
        ]);
    }

    // ─── Notifications ────────────────────────────────────────────────────
    private function notifyAdmins($r): void
    {
        $label    = $this->remittanceLabel();
        $staff    = User::find($r->staff_id);
        $name     = trim(($staff->first_name ?? '') . ' ' . ($staff->last_name ?? ''));
        $diff     = (float) $r->difference;
        $diffText = abs($diff) < 0.01
            ? 'exact match'
            : ($diff > 0 ? 'SOBRA ng ₱' . number_format($diff, 2) : 'KULANG ng ₱' . number_format(abs($diff), 2));

        foreach (User::where('role', 'admin')->where('is_active', true)->get() as $admin) {
            NotificationController::createNotification(
                $admin->id,
                "💰 {$label} Remittance for Review",
                "{$name} remitted ₱" . number_format((float) $r->remitted_amount, 2)
                    . " (expected ₱" . number_format((float) $r->actual_sales_amount, 2) . ", {$diffText}).",
                abs($diff) < 0.01 ? 'info' : 'warning',
                [
                    'remittance_id' => $r->id,
                    'category'      => 'remittance',
                    'priority'      => 'high',
                    'difference'    => $diff,
                    'action'        => ['label' => 'Review', 'route' => $this->adminRoute()],
                ]
            );
        }
    }

    private function notifyStaff($r): void
    {
        $label    = $this->remittanceLabel();
        $remitted = (float) $r->remitted_amount;
        $expected = (float) $r->actual_sales_amount;
        $diff     = round($remitted - $expected, 2);
        $date     = Carbon::parse($r->remittance_date)->format('M d, Y');

        // Balance still left for the staff to remit after this approval
        $dateStr   = Carbon::parse($r->remittance_date)->toDateString();
        $stillLeft = round(max(
            0,
            $this->computeTodayCollection((int) $r->staff_id)
                - $this->approvedTotal((int) $r->staff_id, $dateStr)
        ), 2);

        if (abs($diff) < 0.01) {
            $variance = 'exact';
            $varText  = 'Exact match ✓';
        } elseif ($diff > 0) {
            $variance = 'over';
            $varText  = 'SOBRA ng ₱' . number_format($diff, 2);
        } else {
            $variance = 'short';
            $varText  = 'KULANG ng ₱' . number_format(abs($diff), 2);
        }

        if ($variance === 'exact') {
            $title = "✅ {$label} Remittance Approved";
            $type  = 'success';
            $msg   = "Your {$label} remittance for {$date} (₱" . number_format($remitted, 2) . ") was approved. {$varText}.";
        } else {
            $title = "⚠️ {$label} Remittance Approved — {$varText}";
            $type  = 'warning';
            $msg   = "Approved ₱" . number_format($remitted, 2) . " (expected ₱" . number_format($expected, 2) . ", {$varText}).";
        }

        if ($stillLeft > 0.01) {
            $msg .= " Remaining balance to remit: ₱" . number_format($stillLeft, 2) . ".";
        } else {
            $msg .= " Nothing left to remit for today.";
        }

        NotificationController::createNotification(
            $r->staff_id,
            $title,
            $msg,
            $type,
            [
                'remittance_id' => $r->id,
                'category'      => 'remittance',
                'priority'      => $variance !== 'exact' ? 'high' : 'medium',
                'variance'      => $variance,
                'difference'    => $diff,
                'remitted'      => $remitted,
                'actual'        => $expected,
                'outstanding'   => $stillLeft,
                'action'        => ['label' => 'View', 'route' => $this->staffRoute()],
            ]
        );
    }
}