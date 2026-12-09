// resources/js/components/FuelExpenses.tsx
import React, { useCallback, useEffect, useState } from 'react';
import {
    Table,
    Button,
    Modal,
    Form,
    Input,
    InputNumber,
    Select,
    DatePicker,
    Space,
    Tag,
    Card,
    Row,
    Col,
    message,
    Popconfirm,
    Empty,
} from 'antd';
import {
    PlusOutlined,
    EditOutlined,
    DeleteOutlined,
    ReloadOutlined,
    TagsOutlined,
    DollarOutlined,
} from '@ant-design/icons';
import dayjs, { Dayjs } from 'dayjs';
import api from '../services/api';

const { RangePicker } = DatePicker;

interface Category {
    id: number;
    name: string;
    expenses_count?: number;
    total_amount?: number | null;
}

interface Expense {
    id: number;
    category_id: number;
    expense_date: string;
    amount: number;
    description?: string | null;
    reference_no?: string | null;
    category?: { id: number; name: string };
    recorded_by?: { first_name: string; last_name: string } | null;
}

interface Summary {
    revenue: number;
    cost_of_fuel: number;
    gross_profit: number;
    total_expenses: number;
    net_profit: number;
    net_margin: number;
    by_category: { id: number; name: string; total: number; count: number }[];
}

const money = (n: number | string | null | undefined) =>
    new Intl.NumberFormat('en-PH', {
        style: 'currency',
        currency: 'PHP',
        minimumFractionDigits: 2,
    }).format(Number(n || 0));

const StatBox: React.FC<{
    label: string;
    value: string;
    color: string;
    sub?: string;
}> = ({ label, value, color, sub }) => (
    <Card styles={{ body: { padding: '14px 16px' } }} style={{ borderRadius: 12 }}>
        <div
            style={{
                fontSize: 11,
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: 0.4,
                color: 'var(--text-tertiary)',
            }}
        >
            {label}
        </div>
        <div style={{ fontSize: 20, fontWeight: 700, color, marginTop: 4 }}>
            {value}
        </div>
        {sub && (
            <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginTop: 2 }}>
                {sub}
            </div>
        )}
    </Card>
);

const FuelExpenses: React.FC = () => {
    const [range, setRange] = useState<[Dayjs, Dayjs]>([
        dayjs().startOf('month'),
        dayjs().endOf('month'),
    ]);
    const [categoryFilter, setCategoryFilter] = useState<number | undefined>();

    const [categories, setCategories] = useState<Category[]>([]);
    const [expenses, setExpenses] = useState<Expense[]>([]);
    const [summary, setSummary] = useState<Summary | null>(null);
    const [loading, setLoading] = useState(false);

    // Expense modal
    const [expModal, setExpModal] = useState(false);
    const [editingExp, setEditingExp] = useState<Expense | null>(null);
    const [saving, setSaving] = useState(false);
    const [expForm] = Form.useForm();

    // Category modal
    const [catModal, setCatModal] = useState(false);
    const [editingCat, setEditingCat] = useState<Category | null>(null);
    const [catName, setCatName] = useState('');
    const [catSaving, setCatSaving] = useState(false);

    const params = useCallback(
        () => ({
            date_from: range[0].format('YYYY-MM-DD'),
            date_to: range[1].format('YYYY-MM-DD'),
        }),
        [range],
    );

    const fetchCategories = useCallback(async () => {
        try {
            const r = await api.get('/admin/fuel-expense-categories');
            setCategories(Array.isArray(r.data) ? r.data : []);
        } catch {
            message.error('Failed to load categories');
        }
    }, []);

    const fetchData = useCallback(async () => {
        setLoading(true);
        try {
            const [exp, sum] = await Promise.all([
                api.get('/admin/fuel-expenses', {
                    params: { ...params(), category_id: categoryFilter },
                }),
                api.get('/admin/fuel-expenses/summary', { params: params() }),
            ]);
            setExpenses(Array.isArray(exp.data) ? exp.data : []);
            setSummary(sum.data);
        } catch {
            message.error('Failed to load expenses');
        } finally {
            setLoading(false);
        }
    }, [params, categoryFilter]);

    useEffect(() => {
        fetchCategories();
    }, [fetchCategories]);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    // ─── Expense CRUD ───────────────────────────────────────────────────
    const openAddExpense = () => {
        setEditingExp(null);
        expForm.resetFields();
        expForm.setFieldsValue({ expense_date: dayjs() });
        setExpModal(true);
    };

    const openEditExpense = (e: Expense) => {
        setEditingExp(e);
        expForm.setFieldsValue({
            category_id: e.category_id,
            expense_date: dayjs(e.expense_date),
            amount: Number(e.amount),
            description: e.description ?? '',
            reference_no: e.reference_no ?? '',
        });
        setExpModal(true);
    };

    const saveExpense = async (values: any) => {
        setSaving(true);
        try {
            const payload = {
                category_id: values.category_id,
                expense_date: values.expense_date.format('YYYY-MM-DD'),
                amount: values.amount,
                description: values.description || null,
                reference_no: values.reference_no || null,
            };
            if (editingExp) {
                await api.put(`/admin/fuel-expenses/${editingExp.id}`, payload);
                message.success('Expense updated');
            } else {
                await api.post('/admin/fuel-expenses', payload);
                message.success('Expense recorded');
            }
            setExpModal(false);
            fetchData();
            fetchCategories();
        } catch (err: any) {
            message.error(
                err.response?.data?.message ||
                    Object.values(err.response?.data?.errors ?? {}).flat().join(' ') ||
                    'Failed to save expense',
            );
        } finally {
            setSaving(false);
        }
    };

    const deleteExpense = async (id: number) => {
        try {
            await api.delete(`/admin/fuel-expenses/${id}`);
            message.success('Expense deleted');
            fetchData();
            fetchCategories();
        } catch (err: any) {
            message.error(err.response?.data?.message || 'Failed to delete');
        }
    };

    // ─── Category CRUD ──────────────────────────────────────────────────
    const saveCategory = async () => {
        const name = catName.trim();
        if (!name) return message.warning('Enter a category name');
        setCatSaving(true);
        try {
            if (editingCat) {
                await api.put(`/admin/fuel-expense-categories/${editingCat.id}`, { name });
                message.success('Category updated');
            } else {
                await api.post('/admin/fuel-expense-categories', { name });
                message.success('Category added');
            }
            setCatName('');
            setEditingCat(null);
            fetchCategories();
            fetchData();
        } catch (err: any) {
            message.error(
                err.response?.data?.errors?.name?.[0] ||
                    err.response?.data?.message ||
                    'Failed to save category',
            );
        } finally {
            setCatSaving(false);
        }
    };

    const deleteCategory = async (id: number) => {
        try {
            await api.delete(`/admin/fuel-expense-categories/${id}`);
            message.success('Category deleted');
            fetchCategories();
        } catch (err: any) {
            message.error(err.response?.data?.message || 'Failed to delete');
        }
    };

    // ─── Table ──────────────────────────────────────────────────────────
    const columns = [
        {
            title: 'Date',
            dataIndex: 'expense_date',
            key: 'date',
            width: 110,
            render: (d: string) => dayjs(d).format('MMM DD, YYYY'),
        },
        {
            title: 'Category',
            key: 'category',
            width: 170,
            render: (_: any, r: Expense) => (
                <Tag color="blue" style={{ margin: 0 }}>
                    {r.category?.name ?? '—'}
                </Tag>
            ),
        },
        {
            title: 'Description',
            dataIndex: 'description',
            key: 'description',
            render: (t: string) => (
                <span style={{ color: 'var(--text-secondary)' }}>{t || '—'}</span>
            ),
        },
        {
            title: 'Ref #',
            dataIndex: 'reference_no',
            key: 'ref',
            width: 110,
            render: (t: string) => (
                <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>{t || '—'}</span>
            ),
        },
        {
            title: 'Amount',
            dataIndex: 'amount',
            key: 'amount',
            align: 'right' as const,
            width: 130,
            render: (a: number) => (
                <span style={{ fontWeight: 700, color: 'var(--danger)' }}>{money(a)}</span>
            ),
        },
        {
            title: 'By',
            key: 'by',
            width: 120,
            render: (_: any, r: Expense) => (
                <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                    {r.recorded_by
                        ? `${r.recorded_by.first_name} ${r.recorded_by.last_name}`
                        : '—'}
                </span>
            ),
        },
        {
            title: '',
            key: 'actions',
            width: 90,
            render: (_: any, r: Expense) => (
                <Space size={0}>
                    <Button
                        type="text"
                        size="small"
                        icon={<EditOutlined style={{ color: 'var(--primary)' }} />}
                        onClick={() => openEditExpense(r)}
                    />
                    <Popconfirm
                        title="Delete this expense?"
                        okText="Yes"
                        cancelText="No"
                        okButtonProps={{ danger: true }}
                        onConfirm={() => deleteExpense(r.id)}
                    >
                        <Button
                            type="text"
                            size="small"
                            icon={<DeleteOutlined style={{ color: 'var(--danger)' }} />}
                        />
                    </Popconfirm>
                </Space>
            ),
        },
    ];

    const net = summary?.net_profit ?? 0;

    return (
        <div>
            {/* Filters */}
            <div
                style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 8,
                    marginBottom: 16,
                }}
            >
                <Space wrap>
                    <RangePicker
                        value={range}
                        allowClear={false}
                        onChange={(v) => v && v[0] && v[1] && setRange([v[0], v[1]])}
                        presets={[
                            { label: 'This Month', value: [dayjs().startOf('month'), dayjs().endOf('month')] },
                            {
                                label: 'Last Month',
                                value: [
                                    dayjs().subtract(1, 'month').startOf('month'),
                                    dayjs().subtract(1, 'month').endOf('month'),
                                ],
                            },
                            { label: 'This Year', value: [dayjs().startOf('year'), dayjs().endOf('year')] },
                        ]}
                    />
                    <Select
                        allowClear
                        placeholder="All categories"
                        style={{ width: 200 }}
                        value={categoryFilter}
                        onChange={setCategoryFilter}
                        options={categories.map((c) => ({ value: c.id, label: c.name }))}
                    />
                    <Button icon={<ReloadOutlined />} onClick={fetchData} loading={loading} />
                </Space>
                <Space>
                    <Button icon={<TagsOutlined />} onClick={() => setCatModal(true)}>
                        Categories
                    </Button>
                    <Button type="primary" icon={<PlusOutlined />} onClick={openAddExpense}>
                        Add Expense
                    </Button>
                </Space>
            </div>

            {/* Net profit summary */}
            <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
                <Col xs={12} md={6} lg={4}>
                    <StatBox label="Revenue" value={money(summary?.revenue)} color="var(--success)" />
                </Col>
                <Col xs={12} md={6} lg={5}>
                    <StatBox label="Cost of Fuel" value={money(summary?.cost_of_fuel)} color="var(--text-primary)" />
                </Col>
                <Col xs={12} md={6} lg={5}>
                    <StatBox label="Gross Profit" value={money(summary?.gross_profit)} color="var(--info)" sub="Revenue − Cost" />
                </Col>
                <Col xs={12} md={6} lg={5}>
                    <StatBox label="Expenses" value={money(summary?.total_expenses)} color="var(--danger)" />
                </Col>
                <Col xs={24} md={12} lg={5}>
                    <StatBox
                        label="Net Profit"
                        value={money(net)}
                        color={net >= 0 ? 'var(--success)' : 'var(--danger)'}
                        sub={`${(summary?.net_margin ?? 0).toFixed(1)}% net margin`}
                    />
                </Col>
            </Row>

            <Row gutter={[16, 16]}>
                <Col xs={24} lg={17}>
                    <Table
                        dataSource={expenses}
                        columns={columns}
                        rowKey="id"
                        loading={loading}
                        size="small"
                        pagination={{ pageSize: 10, size: 'small' }}
                        scroll={{ x: 'max-content' }}
                        locale={{ emptyText: 'No expenses recorded for this period.' }}
                        summary={(rows) =>
                            rows.length ? (
                                <Table.Summary.Row style={{ fontWeight: 700 }}>
                                    <Table.Summary.Cell index={0} colSpan={4}>
                                        TOTAL ({rows.length})
                                    </Table.Summary.Cell>
                                    <Table.Summary.Cell index={4} align="right">
                                        <span style={{ color: 'var(--danger)' }}>
                                            {money(rows.reduce((s, r) => s + Number(r.amount), 0))}
                                        </span>
                                    </Table.Summary.Cell>
                                    <Table.Summary.Cell index={5} colSpan={2} />
                                </Table.Summary.Row>
                            ) : null
                        }
                    />
                </Col>

                <Col xs={24} lg={7}>
                    <Card
                        size="small"
                        title={
                            <Space>
                                <DollarOutlined />
                                <span>Expenses by Category</span>
                            </Space>
                        }
                        style={{ borderRadius: 12 }}
                    >
                        {summary && summary.by_category.length > 0 ? (
                            summary.by_category.map((c) => {
                                const pct =
                                    summary.total_expenses > 0
                                        ? (c.total / summary.total_expenses) * 100
                                        : 0;
                                return (
                                    <div key={c.id} style={{ marginBottom: 12 }}>
                                        <div
                                            style={{
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                fontSize: 12,
                                            }}
                                        >
                                            <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                                                {c.name}
                                            </span>
                                            <span style={{ color: 'var(--danger)', fontWeight: 700 }}>
                                                {money(c.total)}
                                            </span>
                                        </div>
                                        <div
                                            style={{
                                                height: 6,
                                                background: 'var(--border-color)',
                                                borderRadius: 3,
                                                marginTop: 4,
                                                overflow: 'hidden',
                                            }}
                                        >
                                            <div
                                                style={{
                                                    width: `${pct}%`,
                                                    height: '100%',
                                                    background: 'var(--danger)',
                                                }}
                                            />
                                        </div>
                                        <div style={{ fontSize: 10, color: 'var(--text-tertiary)', marginTop: 2 }}>
                                            {pct.toFixed(1)}% · {c.count} record{c.count > 1 ? 's' : ''}
                                        </div>
                                    </div>
                                );
                            })
                        ) : (
                            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No expenses" />
                        )}
                    </Card>
                </Col>
            </Row>

            {/* Add / Edit Expense */}
            <Modal
                title={editingExp ? 'Edit Expense' : 'Add Expense'}
                open={expModal}
                onCancel={() => setExpModal(false)}
                footer={null}
                destroyOnClose
                width={480}
            >
                <Form form={expForm} layout="vertical" onFinish={saveExpense}>
                    <Form.Item
                        name="category_id"
                        label="Category"
                        rules={[{ required: true, message: 'Select a category' }]}
                    >
                        <Select
                            placeholder="Select category"
                            showSearch
                            optionFilterProp="label"
                            options={categories.map((c) => ({ value: c.id, label: c.name }))}
                            dropdownRender={(menu) => (
                                <>
                                    {menu}
                                    <div style={{ padding: 6, borderTop: '1px solid var(--border-color)' }}>
                                        <Button
                                            type="link"
                                            size="small"
                                            icon={<PlusOutlined />}
                                            onClick={() => setCatModal(true)}
                                        >
                                            Manage categories
                                        </Button>
                                    </div>
                                </>
                            )}
                        />
                    </Form.Item>

                    <Row gutter={12}>
                        <Col span={12}>
                            <Form.Item
                                name="expense_date"
                                label="Date"
                                rules={[{ required: true }]}
                            >
                                <DatePicker
                                    style={{ width: '100%' }}
                                    disabledDate={(d) => d.isAfter(dayjs(), 'day')}
                                />
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item
                                name="amount"
                                label="Amount (₱)"
                                rules={[{ required: true, message: 'Enter amount' }]}
                            >
                                <InputNumber
                                    style={{ width: '100%' }}
                                    min={0.01}
                                    step={50}
                                    placeholder="0.00"
                                />
                            </Form.Item>
                        </Col>
                    </Row>

                    <Form.Item name="description" label="Description">
                        <Input placeholder="e.g., December electric bill" maxLength={255} />
                    </Form.Item>
                    <Form.Item name="reference_no" label="Reference / OR No.">
                        <Input placeholder="Optional" maxLength={100} />
                    </Form.Item>

                    <div style={{ textAlign: 'right' }}>
                        <Button onClick={() => setExpModal(false)} style={{ marginRight: 8 }}>
                            Cancel
                        </Button>
                        <Button type="primary" htmlType="submit" loading={saving}>
                            {editingExp ? 'Update' : 'Save Expense'}
                        </Button>
                    </div>
                </Form>
            </Modal>

            {/* Categories */}
            <Modal
                title="Expense Categories"
                open={catModal}
                onCancel={() => {
                    setCatModal(false);
                    setEditingCat(null);
                    setCatName('');
                }}
                footer={null}
                width={520}
            >
                <Space.Compact style={{ width: '100%', marginBottom: 12 }}>
                    <Input
                        placeholder={editingCat ? 'Rename category' : 'New category name'}
                        value={catName}
                        onChange={(e) => setCatName(e.target.value)}
                        onPressEnter={saveCategory}
                        maxLength={100}
                    />
                    <Button type="primary" loading={catSaving} onClick={saveCategory}>
                        {editingCat ? 'Update' : 'Add'}
                    </Button>
                    {editingCat && (
                        <Button
                            onClick={() => {
                                setEditingCat(null);
                                setCatName('');
                            }}
                        >
                            Cancel
                        </Button>
                    )}
                </Space.Compact>

                <Table
                    dataSource={categories}
                    rowKey="id"
                    size="small"
                    pagination={false}
                    scroll={{ y: 300 }}
                    columns={[
                        { title: 'Name', dataIndex: 'name', key: 'name' },
                        {
                            title: 'Records',
                            dataIndex: 'expenses_count',
                            key: 'count',
                            align: 'center' as const,
                            width: 80,
                        },
                        {
                            title: 'Total',
                            dataIndex: 'total_amount',
                            key: 'total',
                            align: 'right' as const,
                            width: 120,
                            render: (v: number | null) => money(v),
                        },
                        {
                            title: '',
                            key: 'a',
                            width: 80,
                            render: (_: any, c: Category) => (
                                <Space size={0}>
                                    <Button
                                        type="text"
                                        size="small"
                                        icon={<EditOutlined />}
                                        onClick={() => {
                                            setEditingCat(c);
                                            setCatName(c.name);
                                        }}
                                    />
                                    <Popconfirm
                                        title="Delete category?"
                                        disabled={(c.expenses_count ?? 0) > 0}
                                        onConfirm={() => deleteCategory(c.id)}
                                    >
                                        <Button
                                            type="text"
                                            size="small"
                                            danger
                                            disabled={(c.expenses_count ?? 0) > 0}
                                            icon={<DeleteOutlined />}
                                        />
                                    </Popconfirm>
                                </Space>
                            ),
                        },
                    ]}
                />
            </Modal>
        </div>
    );
};

export default FuelExpenses;