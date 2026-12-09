<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class FuelExpense extends Model
{
    protected $table = 'fuel_expenses';

    protected $fillable = [
        'category_id',
        'expense_date',
        'amount',
        'description',
        'reference_no',
        'recorded_by',
    ];

    protected $casts = [
        'expense_date' => 'date:Y-m-d',
        'amount'       => 'float',
    ];

    public function category()
    {
        return $this->belongsTo(FuelExpenseCategory::class, 'category_id');
    }

    // Hindi pwedeng "recorded_by" ang pangalan, kasi iyon ang column.
    public function recordedBy()
    {
        return $this->belongsTo(User::class, 'recorded_by');
    }
}