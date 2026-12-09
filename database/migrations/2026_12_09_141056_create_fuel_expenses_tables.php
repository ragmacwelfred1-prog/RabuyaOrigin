<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('fuel_expense_categories', function (Blueprint $table) {
            $table->id();
            $table->string('name')->unique();
            $table->timestamps();
        });

        Schema::create('fuel_expenses', function (Blueprint $table) {
            $table->id();
            $table->foreignId('category_id')
                ->constrained('fuel_expense_categories')
                ->restrictOnDelete();
            $table->date('expense_date');
            $table->decimal('amount', 10, 2);
            $table->string('description')->nullable();
            $table->string('reference_no', 100)->nullable();
            $table->foreignId('recorded_by')->nullable()
                ->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->index('expense_date');
        });

        // Default categories
        $now = now();
        foreach ([
            'Salaries', 'Electricity', 'Water', 'Rent',
            'Maintenance & Repairs', 'Supplies', 'Transportation', 'Other',
        ] as $name) {
            DB::table('fuel_expense_categories')->insert([
                'name' => $name, 'created_at' => $now, 'updated_at' => $now,
            ]);
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('fuel_expenses');
        Schema::dropIfExists('fuel_expense_categories');
    }
};