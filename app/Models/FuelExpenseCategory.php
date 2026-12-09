<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class FuelExpenseCategory extends Model
{
    protected $table = 'fuel_expense_categories';

    protected $fillable = ['name'];

    public function expenses()
    {
        return $this->hasMany(FuelExpense::class, 'category_id');
    }
}