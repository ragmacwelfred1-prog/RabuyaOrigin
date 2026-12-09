<?php

namespace App\Http\Controllers\API;

use App\Http\Controllers\Controller;
use App\Models\FuelExpense;
use App\Models\FuelExpenseCategory;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class FuelExpenseController extends Controller
{
    private function denyIfNotAdmin(): ?JsonResponse
    {
        $user = auth()->user();
        if (! $user || $user->role !== 'admin') {
            return response()->json(['message' => 'Admin access only.'], 403);
        }
        return null;
    }

    // ─── CATEGORIES ──────────────────────────────────────────────────────

    public function categories()
    {
        if ($deny = $this->denyIfNotAdmin()) return $deny;

        return response()->json(
            FuelExpenseCategory::withCount('expenses')
                ->withSum('expenses as total_amount', 'amount')
                ->orderBy('name')
                ->get()
        );
    }

    public function storeCategory(Request $request)
    {
        if ($deny = $this->denyIfNotAdmin()) return $deny;

        $data = $request->validate([
            'name' => 'required|string|max:100|unique:fuel_expense_categories,name',
        ]);

        return response()->json(FuelExpenseCategory::create($data), 201);
    }

    public function updateCategory(Request $request, $id)
    {
        if ($deny = $this->denyIfNotAdmin()) return $deny;

        $category = FuelExpenseCategory::findOrFail($id);

        $data = $request->validate([
            'name' => 'required|string|max:100|unique:fuel_expense_categories,name,' . $id,
        ]);

        $category->update($data);
        return response()->json($category);
    }

    public function destroyCategory($id)
    {
        if ($deny = $this->denyIfNotAdmin()) return $deny;

        $category = FuelExpenseCategory::findOrFail($id);

        if ($category->expenses()->exists()) {
            return response()->json([
                'message' => 'Cannot delete a category that already has expenses.',
            ], 422);
        }

        $category->delete();
        return response()->json(['message' => 'Category deleted.']);
    }

    // ─── EXPENSES ────────────────────────────────────────────────────────

    public function index(Request $request)
    {
        if ($deny = $this->denyIfNotAdmin()) return $deny;

        $query = FuelExpense::with(['category:id,name', 'recordedBy:id,first_name,last_name'])
            ->orderByDesc('expense_date')
            ->orderByDesc('id');

        if ($request->filled('date_from')) {
            $query->whereDate('expense_date', '>=', $request->date_from);
        }
        if ($request->filled('date_to')) {
            $query->whereDate('expense_date', '<=', $request->date_to);
        }
        if ($request->filled('category_id')) {
            $query->where('category_id', $request->category_id);
        }

        return response()->json($query->get());
    }

    public function store(Request $request)
    {
        if ($deny = $this->denyIfNotAdmin()) return $deny;

        $data = $request->validate([
            'category_id'  => 'required|exists:fuel_expense_categories,id',
            'expense_date' => 'required|date',
            'amount'       => 'required|numeric|min:0.01',
            'description'  => 'nullable|string|max:255',
            'reference_no' => 'nullable|string|max:100',
        ]);

        $data['recorded_by'] = auth()->id();

        $expense = FuelExpense::create($data);

        Log::info('Fuel expense recorded', ['id' => $expense->id, 'by' => auth()->id()]);

        return response()->json($expense->load('category:id,name'), 201);
    }

    public function update(Request $request, $id)
    {
        if ($deny = $this->denyIfNotAdmin()) return $deny;

        $expense = FuelExpense::findOrFail($id);

        $data = $request->validate([
            'category_id'  => 'required|exists:fuel_expense_categories,id',
            'expense_date' => 'required|date',
            'amount'       => 'required|numeric|min:0.01',
            'description'  => 'nullable|string|max:255',
            'reference_no' => 'nullable|string|max:100',
        ]);

        $expense->update($data);

        return response()->json($expense->load('category:id,name'));
    }

    public function destroy($id)
    {
        if ($deny = $this->denyIfNotAdmin()) return $deny;

        FuelExpense::findOrFail($id)->delete();
        return response()->json(['message' => 'Expense deleted.']);
    }

    // ─── NET PROFIT SUMMARY ──────────────────────────────────────────────
    // GET /admin/fuel-expenses/summary?date_from=YYYY-MM-DD&date_to=YYYY-MM-DD

    public function summary(Request $request)
    {
        if ($deny = $this->denyIfNotAdmin()) return $deny;

        $start = $request->filled('date_from')
            ? Carbon::parse($request->date_from)->startOfDay()
            : now()->startOfMonth();

        $end = $request->filled('date_to')
            ? Carbon::parse($request->date_to)->endOfDay()
            : now()->endOfMonth();

        // Revenue and cost of fuel sold (cost taken from the inventory batch of each sale)
        $sales = DB::table('fuel_sales as fs')
            ->join('fuel_inventory as fi', 'fs.fuel_inventory_id', '=', 'fi.id')
            ->whereBetween('fs.sale_date', [$start, $end])
            ->selectRaw('
                COALESCE(SUM(fs.liters_sold * fs.price_per_liter), 0) as revenue,
                COALESCE(SUM(fs.liters_sold * fi.cost_price_per_liter), 0) as cost,
                COALESCE(SUM(fs.liters_sold), 0) as liters
            ')
            ->first();

        $revenue     = round((float) $sales->revenue, 2);
        $cost        = round((float) $sales->cost, 2);
        $grossProfit = round($revenue - $cost, 2);

        $byCategory = DB::table('fuel_expenses as fe')
            ->join('fuel_expense_categories as c', 'fe.category_id', '=', 'c.id')
            ->whereBetween('fe.expense_date', [$start->toDateString(), $end->toDateString()])
            ->groupBy('c.id', 'c.name')
            ->orderByDesc(DB::raw('SUM(fe.amount)'))
            ->select('c.id', 'c.name', DB::raw('SUM(fe.amount) as total'), DB::raw('COUNT(*) as count'))
            ->get()
            ->map(fn ($r) => [
                'id'    => $r->id,
                'name'  => $r->name,
                'total' => round((float) $r->total, 2),
                'count' => (int) $r->count,
            ]);

        $totalExpenses = round((float) $byCategory->sum('total'), 2);
        $netProfit     = round($grossProfit - $totalExpenses, 2);

        return response()->json([
            'success'        => true,
            'date_from'      => $start->toDateString(),
            'date_to'        => $end->toDateString(),
            'revenue'        => $revenue,
            'cost_of_fuel'   => $cost,
            'liters_sold'    => round((float) $sales->liters, 2),
            'gross_profit'   => $grossProfit,
            'total_expenses' => $totalExpenses,
            'net_profit'     => $netProfit,
            'net_margin'     => $revenue > 0 ? round(($netProfit / $revenue) * 100, 1) : 0,
            'by_category'    => $byCategory,
        ]);
    }
}