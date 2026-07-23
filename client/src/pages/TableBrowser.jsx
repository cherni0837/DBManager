// 테이블 데이터를 페이지네이션 그리드로 조회/추가/수정/삭제한다. 행 카운트(total) 캐싱
// 전략은 loadRows 근처 주석 참고.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Layout, List, Table, Button, Space, Modal, Form, Input, message, Popconfirm, Empty, Typography } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, ReloadOutlined } from '@ant-design/icons';
import api from '../api/client';
import { useConnection } from '../context/ConnectionContext';
import { useConfirmPassword } from '../hooks/useConfirmPassword';
import { useTables } from '../hooks/useTables';

const { Sider, Content } = Layout;

export default function TableBrowser() {
  const { selectedConn, selectedDb } = useConnection();
  const { confirm, modal: confirmModal } = useConfirmPassword();
  const { tables, loadTables } = useTables(selectedConn, selectedDb);
  const [selectedTable, setSelectedTable] = useState(null);
  const [columns, setColumns] = useState([]);
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRow, setEditingRow] = useState(null);
  const [form] = Form.useForm();

  useEffect(() => {
    setSelectedTable(null);
  }, [selectedConn, selectedDb]);

  const loadColumns = () => {
    if (!selectedTable) return;
    api.get(`/${selectedConn}/${encodeURIComponent(selectedDb)}/${encodeURIComponent(selectedTable)}/columns`).then((res) => setColumns(res.data)).catch((err) => message.error(err.message));
  };

  useEffect(() => {
    loadColumns();
    setPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTable]);

  // 이 테이블에 대해 이미 정확한 total을 받아온 적이 있으면, 페이지 이동만으로는 그 값을
  // 재사용해 서버가 COUNT(*)를 반복하지 않도록 한다. 행이 추가/삭제되면 null로 되돌려
  // 다음 로드에서 다시 정확히 카운트하게 한다.
  // 키에 conn/db까지 포함해야 한다 — 테이블명만 쓰면 다른 DB의 동명 테이블로 전환했을 때
  // 그 DB와 무관한 이전 total이 잘못 재사용된다.
  // 주의: 이 화면 밖에서(SQL 실행기 등) 같은 테이블의 행을 추가/삭제해도 이 캐시는 알 수
  // 없다 — 그런 경우 total이 실제와 어긋날 수 있으니 "새로고침" 버튼으로 교정해야 한다.
  const countedTableRef = useRef(null);
  const rowsCacheKey = `${selectedConn}/${selectedDb}/${selectedTable}`;

  const loadRows = () => {
    if (!selectedTable) return;
    setLoading(true);
    const params = { page, pageSize };
    if (countedTableRef.current === rowsCacheKey) params.knownTotal = total;
    api
      .get(`/${selectedConn}/${encodeURIComponent(selectedDb)}/${encodeURIComponent(selectedTable)}/rows`, { params })
      .then((res) => {
        setRows(res.data.rows);
        setTotal(res.data.total);
        countedTableRef.current = rowsCacheKey;
      })
      .catch((err) => message.error(err.message))
      .finally(() => setLoading(false));
  };

  const refreshRows = () => {
    countedTableRef.current = null;
    loadRows();
  };

  useEffect(() => {
    loadRows();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTable, page, pageSize]);

  const pkColumns = useMemo(() => columns.filter((c) => c.keyType === 'PRI').map((c) => c.name), [columns]);

  const openAddModal = () => {
    setEditingRow(null);
    form.resetFields();
    setModalOpen(true);
  };

  const openEditModal = (row) => {
    setEditingRow(row);
    form.setFieldsValue(row);
    setModalOpen(true);
  };

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      const token = await confirm();
      if (!token) return;
      const headers = { 'X-Confirm-Token': token };
      if (editingRow) {
        const pk = Object.fromEntries(pkColumns.map((name) => [name, editingRow[name]]));
        await api.put(`/${selectedConn}/${encodeURIComponent(selectedDb)}/${encodeURIComponent(selectedTable)}/rows`, { pk, values }, { headers });
        message.success('행을 수정했습니다.');
        setModalOpen(false);
        loadRows(); // 행 개수는 그대로이므로 total 재사용 가능
      } else {
        // 손대지 않은 Form.Item은 validateFields()가 undefined로 채워 넣는다. undefined를
        // 그대로 바인딩 파라미터로 보내면 mysql2가 예외를 던져 INSERT 자체가 실패하므로,
        // 건드리지 않은 컬럼은 INSERT 대상에서 빼서 DB 기본값/NULL 허용 규칙을 따르게 한다.
        const insertValues = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined));
        await api.post(`/${selectedConn}/${encodeURIComponent(selectedDb)}/${encodeURIComponent(selectedTable)}/rows`, insertValues, { headers });
        message.success('행을 추가했습니다.');
        setModalOpen(false);
        refreshRows(); // 행이 늘었으므로 total을 다시 계산해야 함
      }
    } catch (err) {
      if (err?.errorFields) return; // form validation error
      message.error(err.message);
    }
  };

  const handleDelete = async (row) => {
    try {
      const token = await confirm();
      if (!token) return;
      const pk = Object.fromEntries(pkColumns.map((name) => [name, row[name]]));
      await api.delete(`/${selectedConn}/${encodeURIComponent(selectedDb)}/${encodeURIComponent(selectedTable)}/rows`, { data: { pk }, headers: { 'X-Confirm-Token': token } });
      message.success('행을 삭제했습니다.');
      refreshRows(); // 행이 줄었으므로 total을 다시 계산해야 함
    } catch (err) {
      message.error(err.message);
    }
  };

  const tableColumns = useMemo(() => {
    const dataColumns = columns.map((c) => ({
      title: `${c.name}${c.keyType === 'PRI' ? ' 🔑' : ''}`,
      dataIndex: c.name,
      key: c.name,
      ellipsis: true,
    }));
    return [
      ...dataColumns,
      {
        title: '작업',
        key: '__actions',
        fixed: 'right',
        width: 100,
        render: (_, row) => (
          <Space>
            <Button size="small" icon={<EditOutlined />} disabled={pkColumns.length === 0} onClick={() => openEditModal(row)} />
            <Popconfirm title="이 행을 삭제할까요?" onConfirm={() => handleDelete(row)} disabled={pkColumns.length === 0}>
              <Button size="small" danger icon={<DeleteOutlined />} disabled={pkColumns.length === 0} />
            </Popconfirm>
          </Space>
        ),
      },
    ];
  }, [columns, pkColumns]);

  return (
    <Layout style={{ background: '#fff' }}>
      <Sider width={220} theme="light" style={{ borderRight: '1px solid #f0f0f0' }}>
        <List
          size="small"
          header={
            <Space style={{ width: '100%', justifyContent: 'space-between' }}>
              <Typography.Text strong>테이블 목록</Typography.Text>
              <Button size="small" icon={<ReloadOutlined />} onClick={loadTables} />
            </Space>
          }
          dataSource={tables}
          renderItem={(t) => (
            <List.Item
              onClick={() => setSelectedTable(t.name)}
              style={{ cursor: 'pointer', background: selectedTable === t.name ? '#e6f4ff' : undefined, paddingLeft: 12 }}
            >
              {t.name}
            </List.Item>
          )}
        />
      </Sider>
      <Content style={{ paddingLeft: 24 }}>
        {!selectedTable ? (
          <Empty description="왼쪽에서 테이블을 선택하세요" style={{ marginTop: 80 }} />
        ) : (
          <>
            <Space style={{ marginBottom: 16 }}>
              <Button type="primary" icon={<PlusOutlined />} onClick={openAddModal}>
                행 추가
              </Button>
              <Button icon={<ReloadOutlined />} onClick={refreshRows}>
                새로고침
              </Button>
            </Space>
            <Table
              rowKey={(row) => pkColumns.map((k) => row[k]).join('-') || JSON.stringify(row)}
              columns={tableColumns}
              dataSource={rows}
              loading={loading}
              scroll={{ x: true }}
              pagination={{
                current: page,
                pageSize,
                total,
                showSizeChanger: true,
                onChange: (p, ps) => {
                  setPage(p);
                  setPageSize(ps);
                },
              }}
            />
          </>
        )}
        <Modal
          title={editingRow ? '행 수정' : '행 추가'}
          open={modalOpen}
          onCancel={() => setModalOpen(false)}
          onOk={handleSubmit}
          destroyOnClose
        >
          <Form form={form} layout="vertical">
            {columns.map((c) => (
              <Form.Item key={c.name} name={c.name} label={c.name}>
                <Input disabled={editingRow && c.keyType === 'PRI'} />
              </Form.Item>
            ))}
          </Form>
        </Modal>
        {confirmModal}
      </Content>
    </Layout>
  );
}
