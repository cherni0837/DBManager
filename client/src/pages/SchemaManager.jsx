// 테이블/컬럼/인덱스 DDL을 폼으로 구성해 실행한다. 컬럼 타입·기본값은 CURRENT_TIMESTAMP 같은
// SQL 표현식도 입력할 수 있어야 해서 자유 텍스트로 받는다(서버 schema.js와 동일한 설계).
import { useEffect, useMemo, useState } from 'react';
import {
  Layout, List, Typography, Button, Space, Table, Tabs, Modal, Form, Input, Checkbox, Select,
  Popconfirm, message, Empty, Divider, Tooltip,
} from 'antd';
import { PlusOutlined, DeleteOutlined, EditOutlined, ReloadOutlined } from '@ant-design/icons';
import api from '../api/client';
import { useConnection } from '../context/ConnectionContext';
import { useConfirmPassword } from '../hooks/useConfirmPassword';
import { useTables } from '../hooks/useTables';

const { Sider, Content } = Layout;

export default function SchemaManager() {
  const { selectedConn, selectedDb } = useConnection();
  const { confirm, modal: confirmModal } = useConfirmPassword();
  const { tables, loadTables } = useTables(selectedConn, selectedDb);
  const [selectedTable, setSelectedTable] = useState(null);
  const [columns, setColumns] = useState([]);
  const [indexes, setIndexes] = useState([]);
  const [tableComment, setTableComment] = useState('');

  const [columnModalOpen, setColumnModalOpen] = useState(false);
  const [editingColumn, setEditingColumn] = useState(null);
  const [indexModalOpen, setIndexModalOpen] = useState(false);
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [tableCommentModalOpen, setTableCommentModalOpen] = useState(false);

  const [columnForm] = Form.useForm();
  const [indexForm] = Form.useForm();
  const [tableForm] = Form.useForm();
  const [tableCommentForm] = Form.useForm();

  useEffect(() => {
    setSelectedTable(null);
  }, [selectedConn, selectedDb]);

  const loadSchema = () => {
    if (!selectedTable) return;
    api
      .get(`/${selectedConn}/${encodeURIComponent(selectedDb)}/schema/${encodeURIComponent(selectedTable)}`)
      .then((res) => {
        setColumns(res.data.columns);
        setTableComment(res.data.tableComment || '');
        const grouped = {};
        for (const row of res.data.indexes) {
          if (!grouped[row.name]) grouped[row.name] = { name: row.name, unique: row.nonUnique === 0, columns: [] };
          grouped[row.name].columns.push(row.column_name);
        }
        setIndexes(Object.values(grouped));
      })
      .catch((err) => message.error(err.message));
  };

  useEffect(() => {
    loadSchema();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTable]);

  const openAddColumn = () => {
    setEditingColumn(null);
    columnForm.resetFields();
    setColumnModalOpen(true);
  };

  const openEditColumn = (col) => {
    setEditingColumn(col);
    columnForm.setFieldsValue({
      name: col.name,
      type: col.type,
      nullable: col.nullable === 'YES',
      defaultValue: col.defaultValue,
      comment: col.comment,
    });
    setColumnModalOpen(true);
  };

  const submitColumn = async () => {
    try {
      const values = await columnForm.validateFields();
      const token = await confirm();
      if (!token) return;
      const headers = { 'X-Confirm-Token': token };
      if (editingColumn) {
        await api.put(`/${selectedConn}/${encodeURIComponent(selectedDb)}/schema/${encodeURIComponent(selectedTable)}/columns/${encodeURIComponent(editingColumn.name)}`, values, { headers });
      } else {
        await api.post(`/${selectedConn}/${encodeURIComponent(selectedDb)}/schema/${encodeURIComponent(selectedTable)}/columns`, values, { headers });
      }
      message.success('컬럼을 저장했습니다.');
      setColumnModalOpen(false);
      loadSchema();
    } catch (err) {
      if (err?.errorFields) return;
      message.error(err.message);
    }
  };

  const deleteColumn = async (col) => {
    try {
      const token = await confirm();
      if (!token) return;
      await api.delete(`/${selectedConn}/${encodeURIComponent(selectedDb)}/schema/${encodeURIComponent(selectedTable)}/columns/${encodeURIComponent(col.name)}`, { headers: { 'X-Confirm-Token': token } });
      message.success('컬럼을 삭제했습니다.');
      loadSchema();
    } catch (err) {
      message.error(err.message);
    }
  };

  const submitIndex = async () => {
    try {
      const values = await indexForm.validateFields();
      const token = await confirm();
      if (!token) return;
      await api.post(`/${selectedConn}/${encodeURIComponent(selectedDb)}/schema/${encodeURIComponent(selectedTable)}/indexes`, values, { headers: { 'X-Confirm-Token': token } });
      message.success('인덱스를 생성했습니다.');
      setIndexModalOpen(false);
      loadSchema();
    } catch (err) {
      if (err?.errorFields) return;
      message.error(err.message);
    }
  };

  const deleteIndex = async (idx) => {
    try {
      const token = await confirm();
      if (!token) return;
      await api.delete(`/${selectedConn}/${encodeURIComponent(selectedDb)}/schema/${encodeURIComponent(selectedTable)}/indexes/${encodeURIComponent(idx.name)}`, { headers: { 'X-Confirm-Token': token } });
      message.success('인덱스를 삭제했습니다.');
      loadSchema();
    } catch (err) {
      message.error(err.message);
    }
  };

  const submitNewTable = async () => {
    try {
      const values = await tableForm.validateFields();
      const token = await confirm();
      if (!token) return;
      await api.post(`/${selectedConn}/${encodeURIComponent(selectedDb)}/schema/tables`, values, { headers: { 'X-Confirm-Token': token } });
      message.success('테이블을 생성했습니다.');
      setTableModalOpen(false);
      tableForm.resetFields();
      loadTables();
    } catch (err) {
      if (err?.errorFields) return;
      message.error(err.message);
    }
  };

  const openTableCommentModal = () => {
    tableCommentForm.setFieldsValue({ comment: tableComment });
    setTableCommentModalOpen(true);
  };

  const submitTableComment = async () => {
    try {
      const values = await tableCommentForm.validateFields();
      const token = await confirm();
      if (!token) return;
      await api.put(`/${selectedConn}/${encodeURIComponent(selectedDb)}/schema/${encodeURIComponent(selectedTable)}/comment`, values, { headers: { 'X-Confirm-Token': token } });
      message.success('테이블 설명을 저장했습니다.');
      setTableCommentModalOpen(false);
      loadSchema();
      loadTables();
    } catch (err) {
      if (err?.errorFields) return;
      message.error(err.message);
    }
  };

  const deleteTable = async () => {
    try {
      const token = await confirm();
      if (!token) return;
      await api.delete(`/${selectedConn}/${encodeURIComponent(selectedDb)}/schema/tables/${encodeURIComponent(selectedTable)}`, { headers: { 'X-Confirm-Token': token } });
      message.success('테이블을 삭제했습니다.');
      setSelectedTable(null);
      loadTables();
    } catch (err) {
      message.error(err.message);
    }
  };

  const columnTableRows = useMemo(
    () => [
      {
        title: '작업',
        key: '__actions',
        width: 100,
        render: (_, col) => (
          <Space>
            <Button size="small" onClick={() => openEditColumn(col)}>수정</Button>
            <Popconfirm title="이 컬럼을 삭제할까요?" onConfirm={() => deleteColumn(col)}>
              <Button size="small" danger icon={<DeleteOutlined />} />
            </Popconfirm>
          </Space>
        ),
      },
      { title: '컬럼명', dataIndex: 'name', key: 'name' },
      { title: '타입', dataIndex: 'type', key: 'type' },
      { title: 'NULL 허용', dataIndex: 'nullable', key: 'nullable' },
      { title: '키', dataIndex: 'keyType', key: 'keyType' },
      { title: '기본값', dataIndex: 'defaultValue', key: 'defaultValue' },
      { title: 'Extra', dataIndex: 'extra', key: 'extra' },
      { title: '설명', dataIndex: 'comment', key: 'comment', ellipsis: true },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedTable],
  );

  return (
    <Layout style={{ background: '#fff' }}>
      <Sider width={220} theme="light" style={{ borderRight: '1px solid #f0f0f0' }}>
        <div style={{ padding: 8 }}>
          <Button block icon={<PlusOutlined />} onClick={() => setTableModalOpen(true)}>
            새 테이블
          </Button>
        </div>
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
              <Tooltip title={t.comment || '설명 없음'} placement="right">
                <span>{t.name}</span>
              </Tooltip>
            </List.Item>
          )}
        />
      </Sider>
      <Content style={{ paddingLeft: 24 }}>
        {!selectedTable ? (
          <Empty description="왼쪽에서 테이블을 선택하세요" style={{ marginTop: 80 }} />
        ) : (
          <>
            <Space style={{ marginBottom: 4 }}>
              <Typography.Title level={5} style={{ margin: 0 }}>{selectedTable}</Typography.Title>
              <Button icon={<ReloadOutlined />} onClick={loadSchema}>
                새로고침
              </Button>
              <Popconfirm title="이 테이블을 삭제할까요? 되돌릴 수 없습니다." onConfirm={deleteTable}>
                <Button danger icon={<DeleteOutlined />}>테이블 삭제</Button>
              </Popconfirm>
            </Space>
            <div style={{ marginBottom: 16 }}>
              <Typography.Text type="secondary">{tableComment || '설명 없음'}</Typography.Text>{' '}
              <Button size="small" type="link" icon={<EditOutlined />} onClick={openTableCommentModal}>
                설명 수정
              </Button>
            </div>
            <Tabs
              items={[
                {
                  key: 'columns',
                  label: '컬럼',
                  children: (
                    <>
                      <Button icon={<PlusOutlined />} onClick={openAddColumn} style={{ marginBottom: 12 }}>
                        컬럼 추가
                      </Button>
                      <Table rowKey="name" columns={columnTableRows} dataSource={columns} pagination={false} size="small" />
                    </>
                  ),
                },
                {
                  key: 'indexes',
                  label: '인덱스',
                  children: (
                    <>
                      <Button icon={<PlusOutlined />} onClick={() => setIndexModalOpen(true)} style={{ marginBottom: 12 }}>
                        인덱스 추가
                      </Button>
                      <Table
                        rowKey="name"
                        pagination={false}
                        size="small"
                        dataSource={indexes}
                        columns={[
                          { title: '인덱스명', dataIndex: 'name', key: 'name' },
                          { title: '컬럼', dataIndex: 'columns', key: 'columns', render: (cols) => cols.join(', ') },
                          { title: '유니크', dataIndex: 'unique', key: 'unique', render: (v) => (v ? 'Y' : 'N') },
                          {
                            title: '작업',
                            key: '__actions',
                            render: (_, idx) => (
                              <Popconfirm title="이 인덱스를 삭제할까요?" onConfirm={() => deleteIndex(idx)}>
                                <Button size="small" danger icon={<DeleteOutlined />} />
                              </Popconfirm>
                            ),
                          },
                        ]}
                      />
                    </>
                  ),
                },
              ]}
            />
          </>
        )}

        <Modal
          title={editingColumn ? '컬럼 수정' : '컬럼 추가'}
          open={columnModalOpen}
          onCancel={() => setColumnModalOpen(false)}
          onOk={submitColumn}
          destroyOnClose
        >
          <Form form={columnForm} layout="vertical" initialValues={{ nullable: true }}>
            <Form.Item name="name" label="컬럼명" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
            <Form.Item name="type" label="타입 (예: VARCHAR(255), INT, DATETIME)" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
            <Form.Item name="defaultValue" label="기본값 (표현식 그대로 입력, 문자열은 따옴표 포함)">
              <Input placeholder="예: 0, 'active', CURRENT_TIMESTAMP" />
            </Form.Item>
            <Form.Item name="comment" label="설명">
              <Input.TextArea rows={3} autoSize={{ minRows: 3, maxRows: 8 }} />
            </Form.Item>
            <Form.Item name="nullable" valuePropName="checked">
              <Checkbox>NULL 허용</Checkbox>
            </Form.Item>
          </Form>
        </Modal>

        <Modal
          title="테이블 설명 수정"
          open={tableCommentModalOpen}
          onCancel={() => setTableCommentModalOpen(false)}
          onOk={submitTableComment}
          destroyOnClose
        >
          <Form form={tableCommentForm} layout="vertical">
            <Form.Item name="comment" label="설명">
              <Input.TextArea rows={3} />
            </Form.Item>
          </Form>
        </Modal>

        <Modal
          title="인덱스 추가"
          open={indexModalOpen}
          onCancel={() => setIndexModalOpen(false)}
          onOk={submitIndex}
          destroyOnClose
        >
          <Form form={indexForm} layout="vertical">
            <Form.Item name="name" label="인덱스명" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
            <Form.Item name="columns" label="대상 컬럼" rules={[{ required: true }]}>
              <Select mode="multiple" options={columns.map((c) => ({ value: c.name, label: c.name }))} />
            </Form.Item>
            <Form.Item name="unique" valuePropName="checked">
              <Checkbox>유니크 인덱스</Checkbox>
            </Form.Item>
          </Form>
        </Modal>

        <Modal
          title="새 테이블 생성"
          open={tableModalOpen}
          onCancel={() => setTableModalOpen(false)}
          onOk={submitNewTable}
          destroyOnClose
          width={700}
        >
          <Form form={tableForm} layout="vertical" initialValues={{ columns: [{ name: 'id', type: 'INT', primaryKey: true, autoIncrement: true, nullable: false }] }}>
            <Form.Item name="table" label="테이블명" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
            <Form.Item name="tableComment" label="테이블 설명">
              <Input />
            </Form.Item>
            <Divider>컬럼</Divider>
            <Form.List name="columns">
              {(fields, { add, remove }) => (
                <>
                  {fields.map((field) => (
                    <Space key={field.key} align="baseline" style={{ display: 'flex', marginBottom: 8 }}>
                      <Form.Item name={[field.name, 'name']} rules={[{ required: true, message: '컬럼명 필요' }]}>
                        <Input placeholder="컬럼명" />
                      </Form.Item>
                      <Form.Item name={[field.name, 'type']} rules={[{ required: true, message: '타입 필요' }]}>
                        <Input placeholder="타입" />
                      </Form.Item>
                      <Form.Item name={[field.name, 'comment']}>
                        <Input placeholder="설명" />
                      </Form.Item>
                      <Form.Item name={[field.name, 'nullable']} valuePropName="checked">
                        <Checkbox>NULL</Checkbox>
                      </Form.Item>
                      <Form.Item name={[field.name, 'primaryKey']} valuePropName="checked">
                        <Checkbox>PK</Checkbox>
                      </Form.Item>
                      <Form.Item name={[field.name, 'autoIncrement']} valuePropName="checked">
                        <Checkbox>AI</Checkbox>
                      </Form.Item>
                      <Button danger onClick={() => remove(field.name)}>삭제</Button>
                    </Space>
                  ))}
                  <Button block icon={<PlusOutlined />} onClick={() => add({ nullable: true })}>
                    컬럼 추가
                  </Button>
                </>
              )}
            </Form.List>
          </Form>
        </Modal>
        {confirmModal}
      </Content>
    </Layout>
  );
}
