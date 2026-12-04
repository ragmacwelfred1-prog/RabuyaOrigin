<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class DatabaseSeeder_true extends Seeder
{
    public function run(): void
    {
        DB::statement('SET FOREIGN_KEY_CHECKS=0');

        $tables = [
            'inventory_logs', 'gasoline_payments', 'fuel_sales', 'fuel_inventory',
            'fuel_remittances', 'parking_remittances', 'parking_payments',
            'parking_transactions', 'bookings', 'vehicles', 'promo',
            'parking_slots', 'fuel_products', 'suppliers', 'otp_codes',
            'user_notifications', 'users',
        ];

        foreach ($tables as $table) {
            DB::table($table)->truncate();
        }

        DB::statement('SET FOREIGN_KEY_CHECKS=1');

        // ─── 1. Admin ────────────────────────────────────────────────
        User::create([
            'email'          => 'ragmacwelfred1@gmail.com',
            'password'       => Hash::make('password123'),
            'first_name'     => 'Admin',
            'middle_name'    => null,
            'last_name'      => 'User',
            'phone_number'   => '09123456789',
            'address'        => '123 Admin St, Manila, Philippines',
            'role'           => 'admin',
            'customer_type'  => null,
            'employee_id'    => 'ADMIN001',
            'is_active'      => true,
            'email_verified' => true,
        ]);

        // ─── 2. Staff ────────────────────────────────────────────────
        User::create([
            'email'          => 'staff1@parking.com',
            'password'       => Hash::make('password123'),
            'first_name'     => 'John',
            'middle_name'    => 'Michael',
            'last_name'      => 'Doe',
            'phone_number'   => '09234567890',
            'address'        => '456 Staff St, Quezon City, Philippines',
            'role'           => 'staff',
            'customer_type'  => null,
            'employee_id'    => 'EMP001',
            'is_active'      => true,
            'email_verified' => true,
        ]);

        User::create([
            'email'          => 'staff2@parking.com',
            'password'       => Hash::make('password123'),
            'first_name'     => 'Jane',
            'middle_name'    => 'Marie',
            'last_name'      => 'Smith',
            'phone_number'   => '09345678901',
            'address'        => '789 Staff Ave, Makati City, Philippines',
            'role'           => 'staff',
            'customer_type'  => null,
            'employee_id'    => 'EMP002',
            'is_active'      => true,
            'email_verified' => true,
        ]);

        $this->command->info('Database seeded successfully!');
        $this->command->info('Admin: ragmacwelfred1@gmail.com / password123');
        $this->command->info('Staff: staff1@parking.com / password123');
        $this->command->info('Staff: staff2@parking.com / password123');
    }
}