import React from 'react';
import { Modal, Button, Tag, Popconfirm, Alert, message } from 'antd';
import {
    CheckCircleOutlined,
    CloseCircleOutlined,
    ClockCircleOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import api from '../services/api';

export interface RemittanceRecord {
    id: number;
    staff_id: number;
    staff?: {
        first_name: string;
        last_name: string;
        email: string;
        employee_id?: string;
    };
    reviewer?: { first_name: string; last_name: string } | null;
    remittance_date: string;
    remitted_amount: number | string;
    actual_sales_amount: number | string; // expected amount at submission
    difference: number | string;          // remitted - expected
    // 'rejected' is kept only so old records in the DB still display correctly
    status: 'pending' | 'approved' | 'rejected';
    reject_reason?: string | null;
    reviewed_at: string | null;
    created_at: string;
}

export const fmtPHP = (n: any) =>
    new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(
        Number(n ?? 0),
    );

export const RemittanceStatusTag: React.FC<{ status: RemittanceRecord['status'] }> = ({
    status,
}) => {
    if (status === 'approved')
        return (
            <Tag icon={<CheckCircleOutlined />} color="success" style={{ margin: 0 }}>
                APPROVED
            </Tag>
        );
    // Legacy rows only: rejecting no longer exists
    if (status === 'rejected')
        return (
            <Tag icon={<CloseCircleOutlined />} color="default" style={{ margin: 0 }}>
                REJECTED (old)
            </Tag>
        );
    return (
        <Tag icon={<ClockCircleOutlined />} color="warning" style={{ margin: 0 }}>
            PENDING REVIEW
        </Tag>
    );
};

export const VarianceTag: React.FC<{ difference: number | string }> = ({ difference }) => {
    const d = Number(difference ?? 0);
    if (Math.abs(d) < 0.01) return <Tag color="success">Exact match ✓</Tag>;
    if (d < 0) return <Tag color="error">Short {fmtPHP(Math.abs(d))}</Tag>;
    return <Tag color="warning">Over {fmtPHP(d)}</Tag>;
};

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
    <div
        style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '8px 0',
            borderBottom: '1px solid var(--border-color)',
        }}
    >
        <span style={{ color: 'var(--text-secondary)', fontSize: 13 }}>{label}</span>
        <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{children}</span>
    </div>
);

interface Props {
    record: RemittanceRecord | null;
    /** '/admin/remittances' or '/admin/parking-remittances' */
    baseUrl: string;
    title: string;
    onClose: () => void;
    onReviewed: () => void;
}

export const RemittanceDetailModal: React.FC<Props> = ({
    record,
    baseUrl,
    title,
    onClose,
    onReviewed,
}) => {
    const isAdmin = localStorage.getItem('user_type') === 'admin';
    const [busy, setBusy] = React.useState(false);

    if (!record) return null;

    const canReview = isAdmin && record.status === 'pending';
    const diff = Number(record.difference ?? 0);
    const isShort = diff < -0.01;
    const isOver = diff > 0.01;

    const approve = async () => {
        setBusy(true);
        try {
            await api.patch(`${baseUrl}/${record.id}`, { status: 'approved' });
            message.success('Remittance approved.');
            onReviewed();
            onClose();
        } catch (e: any) {
            message.error(
                e.response?.data?.message ||
                    Object.values(e.response?.data?.errors ?? {}).flat().join(' ') ||
                    'Failed to approve remittance.',
            );
        } finally {
            setBusy(false);
        }
    };

    const approveTitle = isShort
        ? `Approve even though it is SHORT by ${fmtPHP(Math.abs(diff))}? Staff still needs to remit the remaining balance.`
        : isOver
          ? `Approve even though it is OVER by ${fmtPHP(diff)}?`
          : 'Approve this remittance?';

    const footer = !canReview
        ? [
              <Button key="close" onClick={onClose}>
                  Close
              </Button>,
          ]
        : [
              <Button key="close" onClick={onClose} disabled={busy}>
                  Close
              </Button>,
              <Popconfirm
                  key="approve"
                  title={approveTitle}
                  okText="Yes, approve"
                  cancelText="Cancel"
                  onConfirm={approve}
              >
                  <Button type="primary" icon={<CheckCircleOutlined />} loading={busy}>
                      Approve
                  </Button>
              </Popconfirm>,
          ];

    return (
        <Modal
            open
            title={title}
            onCancel={busy ? undefined : onClose}
            footer={footer}
            width={540}
            destroyOnClose
        >
            <Row label="Staff">
                {record.staff?.first_name} {record.staff?.last_name}
            </Row>
            <Row label="Remittance Date">{dayjs(record.remittance_date).format('MMM DD, YYYY')}</Row>
            <Row label="Expected (system)">{fmtPHP(record.actual_sales_amount)}</Row>
            <Row label="Remitted by staff">
                <span style={{ color: 'var(--success)' }}>{fmtPHP(record.remitted_amount)}</span>
            </Row>
            <Row label="Difference">
                <VarianceTag difference={record.difference} />
            </Row>
            <Row label="Status">
                <RemittanceStatusTag status={record.status} />
            </Row>
            <Row label="Submitted">{dayjs(record.created_at).format('MMM DD, YYYY h:mm A')}</Row>

            {record.reviewed_at && (
                <Row label="Reviewed">
                    {dayjs(record.reviewed_at).format('MMM DD, YYYY h:mm A')}
                    {record.reviewer
                        ? ` · ${record.reviewer.first_name} ${record.reviewer.last_name}`
                        : ''}
                </Row>
            )}

            {record.status === 'rejected' && record.reject_reason && (
                <Alert
                    style={{ marginTop: 14 }}
                    type="info"
                    showIcon
                    message="Old rejection (no longer used)"
                    description={record.reject_reason}
                />
            )}

            {canReview && isShort && (
                <Alert
                    style={{ marginTop: 14 }}
                    type="warning"
                    showIcon
                    message={`Short by ${fmtPHP(Math.abs(diff))}`}
                    description="You can still approve this. Only the remitted amount will be deducted, and staff will need to remit the remaining balance."
                />
            )}

            {canReview && isOver && (
                <Alert
                    style={{ marginTop: 14 }}
                    type="warning"
                    showIcon
                    message={`Over by ${fmtPHP(diff)}`}
                    description="The remitted amount is higher than the expected amount."
                />
            )}
        </Modal>
    );
};