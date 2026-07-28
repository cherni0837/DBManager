// DB 계정 생성/삭제, 용도 메모, 테이블 단위 권한 매트릭스(GRANT/REVOKE)를 관리한다.
import { useEffect, useMemo, useState } from 'react';
import {
  Layout, Table, Button, Space, Modal, Form, Input, Checkbox, Select, Popconfirm, message,
  Typography, List, Divider, Tooltip,
} from 'antd';
import { PlusOutlined, DeleteOutlined, EditOutlined, ReloadOutlined, ArrowLeftOutlined } from '@ant-design/icons';
import api from '../api/client';
import { useConnection } from '../context/ConnectionContext';
import { useConfirmPassword } from '../hooks/useConfirmPassword';

const { Sider, Content } = Layout;

// 매트릭스에서 개별 토글 가능한 권한 목록. ALL PRIVILEGES는 여기 없다 — 매트릭스는 테이블
// 단위 정밀 제어가 목적이라, 이미 있는 ALL PRIVILEGES 그랜트는 이 목록 전체를 체크된 것으로
// 펼쳐서 보여준다(아래 initialMatrix 계산부 참고).
const MATRIX_PRIVILEGES = [
  'SELECT', 'INSERT', 'UPDATE', 'DELETE',
  'CREATE', 'DROP', 'ALTER', 'INDEX', 'REFERENCES', 'CREATE VIEW', 'SHOW VIEW',
];

export default function UserManager() {
  const { selectedConn, databases } = useConnection();
  const { confirm, modal: confirmModal } = useConfirmPassword();
  const [users, setUsers] = useState([]);
  const [selectedUser, setSelectedUser] = useState(null);
  const [rawGrants, setRawGrants] = useState([]);
  const [parsedGrants, setParsedGrants] = useState([]);

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [createForm] = Form.useForm();
  const [noteForm] = Form.useForm();

  const [grantDb, setGrantDb] = useState(null);
  const [grantTables, setGrantTables] = useState([]);
  const [initialMatrix, setInitialMatrix] = useState({});
  const [matrix, setMatrix] = useState({});

  const loadUsers = () => {
    if (!selectedConn) return;
    api.get(`/${selectedConn}/users`).then((res) => setUsers(res.data)).catch((err) => message.error(err.message));
  };

  useEffect(() => {
    setSelectedUser(null);
    loadUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedConn]);

  const loadGrants = () => {
    if (!selectedUser) return;
    api
      .get(`/${selectedConn}/users/${encodeURIComponent(selectedUser.user)}/${encodeURIComponent(selectedUser.host)}/grants`)
      .then((res) => {
        setRawGrants(res.data.raw);
        setParsedGrants(res.data.parsed);
      })
      .catch((err) => message.error(err.message));
  };

  useEffect(() => {
    setGrantDb(null);
    loadGrants();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedUser]);

  useEffect(() => {
    if (!selectedConn || !grantDb) {
      setGrantTables([]);
      return undefined;
    }
    // grantDb를 빠르게 여러 번 바꾸면 이전 요청이 나중에 응답할 수 있다. 이 effect가
    // 재실행(=grantDb가 다시 바뀜)되면 이전 요청의 응답은 stale로 간주해 무시한다.
    let cancelled = false;
    api
      .get(`/${selectedConn}/${encodeURIComponent(grantDb)}/tables`)
      .then((res) => {
        if (!cancelled) setGrantTables(res.data);
      })
      .catch((err) => {
        if (!cancelled) message.error(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedConn, grantDb]);

  // 권한 문자열 목록에서 매트릭스가 다루는 권한만 Set으로 뽑는다. ALL PRIVILEGES는 개별
  // 권한의 합집합으로 펼쳐서, 화면에서 "다 체크된 상태"로 일관되게 보이게 한다.
  const toPrivilegeSet = (grants) => {
    const set = new Set();
    for (const g of grants) {
      if (g.privileges.includes('ALL PRIVILEGES')) MATRIX_PRIVILEGES.forEach((p) => set.add(p));
      else g.privileges.forEach((p) => { if (MATRIX_PRIVILEGES.includes(p)) set.add(p); });
    }
    return set;
  };

  // 전역(*.*) 권한 — 이 화면에서는 부여도 회수도 하지 않는다(서버 전체를 좌우하는 조작이라
  // DBA가 직접 다뤄야 함). 아래 두 편집 영역에서 "이미 부여됨"으로 표시만 하고 잠근다.
  const globalPrivileges = useMemo(
    () => toPrivilegeSet(parsedGrants.filter((g) => g.db === '*' && g.table === '*')),
    [parsedGrants],
  );

  // 선택한 DB 전체(db.*)에 현재 부여되어 있는 권한 — 서버에서 받은 "현재 상태" 스냅샷.
  const dbLevelInitial = useMemo(
    () => (grantDb ? toPrivilegeSet(parsedGrants.filter((g) => g.db === grantDb && g.table === '*')) : new Set()),
    [grantDb, parsedGrants],
  );

  // 테이블 매트릭스에서 "더 넓은 범위로 이미 부여됨"으로 볼 권한 = 전역 + DB 전체.
  // 매트릭스는 이걸 각 행에 "체크+비활성화"로 표시만 하고 개별 테이블 단위로 회수하지 않는다
  // (db.* 는 위의 "DB 전체 권한"에서, *.* 는 DBA가 직접 다룬다).
  const inheritedPrivileges = useMemo(
    () => new Set([...globalPrivileges, ...dbLevelInitial]),
    [globalPrivileges, dbLevelInitial],
  );

  // ── DB 전체(db.*) 권한 편집 상태 ──────────────────────────────────────────
  // 매트릭스와 같은 구조: dbLevelInitial 이 "현재 상태", dbLevel 이 "편집 중인 다음 상태",
  // 그 차이만 GRANT/REVOKE 로 보낸다.
  const [dbLevel, setDbLevel] = useState(new Set());
  useEffect(() => {
    setDbLevel(new Set(dbLevelInitial));
  }, [dbLevelInitial]);

  const dbLevelChanges = useMemo(() => ({
    add: [...dbLevel].filter((p) => !dbLevelInitial.has(p)),
    remove: [...dbLevelInitial].filter((p) => !dbLevel.has(p)),
  }), [dbLevel, dbLevelInitial]);
  const hasDbLevelChanges = dbLevelChanges.add.length > 0 || dbLevelChanges.remove.length > 0;

  const toggleDbLevel = (privilege) => {
    setDbLevel((prev) => {
      const next = new Set(prev);
      if (next.has(privilege)) next.delete(privilege);
      else next.add(privilege);
      return next;
    });
  };

  const applyDbLevel = async () => {
    try {
      const token = await confirm();
      if (!token) return;
      await api.put(
        `/${selectedConn}/users/${encodeURIComponent(selectedUser.user)}/${encodeURIComponent(selectedUser.host)}/grants/database`,
        { db: grantDb, ...dbLevelChanges },
        { headers: { 'X-Confirm-Token': token } },
      );
      message.success(`${grantDb} 전체 권한을 적용했습니다.`);
      loadGrants();
    } catch (err) {
      message.error(err.message);
    }
  };

  useEffect(() => {
    if (!grantDb || grantTables.length === 0) {
      setInitialMatrix({});
      setMatrix({});
      return;
    }
    const next = {};
    for (const t of grantTables) {
      const g = parsedGrants.find((x) => x.db === grantDb && x.table === t.name);
      let privileges = [];
      if (g) {
        privileges = g.privileges.includes('ALL PRIVILEGES')
          ? MATRIX_PRIVILEGES
          : g.privileges.filter((p) => MATRIX_PRIVILEGES.includes(p));
      }
      next[t.name] = new Set(privileges);
    }
    setInitialMatrix(next);
    setMatrix(next);
  }, [grantDb, grantTables, parsedGrants]);

  // initialMatrix는 서버에서 받아온 "현재 상태" 스냅샷, matrix는 사용자가 체크박스를
  // 눌러 편집 중인 "다음 상태"다. applyMatrix가 이 둘의 차이(diff)만 GRANT/REVOKE로 보낸다.
  const toggleCell = (table, privilege) => {
    setMatrix((prev) => {
      const next = { ...prev };
      const set = new Set(next[table]);
      if (set.has(privilege)) set.delete(privilege);
      else set.add(privilege);
      next[table] = set;
      return next;
    });
  };

  // hasPendingChanges와 applyMatrix가 "무엇이 바뀌었는지" 판단하는 기준이 어긋나면 안 되므로
  // (예: 버튼은 활성인데 실제로는 보낼 변경이 없는 등) 하나의 diff 계산을 공유한다. matrix/
  // initialMatrix가 바뀔 때만 재계산하도록 useMemo로 감싼다(체크박스 토글마다 grantTables
  // 전체를 다시 순회하지 않게).
  const matrixChanges = useMemo(() => {
    const changes = [];
    for (const t of grantTables) {
      const before = initialMatrix[t.name] || new Set();
      const after = matrix[t.name] || new Set();
      const add = [...after].filter((p) => !before.has(p));
      const remove = [...before].filter((p) => !after.has(p));
      if (add.length > 0 || remove.length > 0) changes.push({ table: t.name, add, remove });
    }
    return changes;
  }, [grantTables, initialMatrix, matrix]);

  const hasPendingChanges = matrixChanges.length > 0;

  const resetMatrix = () => setMatrix(initialMatrix);

  const applyMatrix = async () => {
    const changes = matrixChanges;
    if (changes.length === 0) {
      message.info('변경된 권한이 없습니다.');
      return;
    }
    try {
      const token = await confirm();
      if (!token) return;
      await api.put(
        `/${selectedConn}/users/${encodeURIComponent(selectedUser.user)}/${encodeURIComponent(selectedUser.host)}/grants/apply`,
        { db: grantDb, changes },
        { headers: { 'X-Confirm-Token': token } },
      );
      message.success('권한을 적용했습니다.');
      loadGrants();
    } catch (err) {
      message.error(err.message);
    }
  };

  const submitCreateUser = async () => {
    try {
      const values = await createForm.validateFields();
      const token = await confirm();
      if (!token) return;
      await api.post(`/${selectedConn}/users`, values, { headers: { 'X-Confirm-Token': token } });
      message.success('계정을 생성했습니다.');
      setCreateModalOpen(false);
      createForm.resetFields();
      loadUsers();
    } catch (err) {
      if (err?.errorFields) return;
      message.error(err.message);
    }
  };

  const deleteUser = async (u) => {
    try {
      const token = await confirm();
      if (!token) return;
      await api.delete(`/${selectedConn}/users/${encodeURIComponent(u.user)}/${encodeURIComponent(u.host)}`, { headers: { 'X-Confirm-Token': token } });
      message.success('계정을 삭제했습니다.');
      if (selectedUser?.user === u.user && selectedUser?.host === u.host) setSelectedUser(null);
      loadUsers();
    } catch (err) {
      message.error(err.message);
    }
  };

  const openNoteModal = () => {
    noteForm.setFieldsValue({ note: selectedUser.note });
    setNoteModalOpen(true);
  };

  const submitNote = async () => {
    try {
      const values = await noteForm.validateFields();
      const token = await confirm();
      if (!token) return;
      await api.put(
        `/${selectedConn}/users/${encodeURIComponent(selectedUser.user)}/${encodeURIComponent(selectedUser.host)}/note`,
        values,
        { headers: { 'X-Confirm-Token': token } },
      );
      message.success('용도를 저장했습니다.');
      setNoteModalOpen(false);
      setSelectedUser((prev) => ({ ...prev, note: values.note }));
      loadUsers();
    } catch (err) {
      if (err?.errorFields) return;
      message.error(err.message);
    }
  };

  const userListTable = (
    <>
      <Space style={{ marginBottom: 12, width: '100%' }}>
        <Button icon={<PlusOutlined />} onClick={() => setCreateModalOpen(true)}>
          계정 생성
        </Button>
        <Button icon={<ReloadOutlined />} onClick={loadUsers}>
          새로고침
        </Button>
      </Space>
      <Table
        rowKey={(u) => `${u.user}@${u.host}`}
        size="small"
        dataSource={users}
        pagination={false}
        onRow={(u) => ({ onClick: () => setSelectedUser(u), style: { cursor: 'pointer' } })}
        rowClassName={(u) => (selectedUser?.user === u.user && selectedUser?.host === u.host ? 'ant-table-row-selected' : '')}
        columns={[
          { title: '계정', dataIndex: 'user', key: 'user', width: 120, ellipsis: true },
          { title: '호스트', dataIndex: 'host', key: 'host', width: 120, ellipsis: true },
          { title: '용도', dataIndex: 'note', key: 'note', ellipsis: true },
          {
            title: '',
            key: '__actions',
            width: 40,
            align: 'center',
            render: (_, u) => (
              <Popconfirm title="이 계정을 삭제할까요?" onConfirm={() => deleteUser(u)}>
                <Button size="small" danger icon={<DeleteOutlined />} onClick={(e) => e.stopPropagation()} />
              </Popconfirm>
            ),
          },
        ]}
      />
    </>
  );

  // "계정 생성" 모달과 confirmModal은 목록 뷰/상세 뷰 어느 쪽에서도 열 수 있어야 하므로,
  // 두 분기 안에 각각 복붙하는 대신 바깥에서 한 번만 렌더링해 공유한다.
  return (
    <>
      {!selectedUser ? (
        <Layout style={{ background: '#fff' }}>
          <Content>{userListTable}</Content>
        </Layout>
      ) : (
        <Layout style={{ background: '#fff' }}>
          <Sider width={320} theme="light" style={{ borderRight: '1px solid #f0f0f0', paddingRight: 16 }}>
            {userListTable}
          </Sider>
          <Content style={{ paddingLeft: 24 }}>
            <>
                <Space style={{ marginBottom: 4 }}>
                  <Button icon={<ArrowLeftOutlined />} onClick={() => setSelectedUser(null)}>
                    목록으로
                  </Button>
                  <Typography.Title level={5} style={{ margin: 0 }}>{selectedUser.user}@{selectedUser.host}</Typography.Title>
                  <Button icon={<ReloadOutlined />} onClick={loadGrants}>
                    새로고침
                  </Button>
                </Space>
                <div style={{ marginBottom: 16 }}>
                  <Typography.Text type="secondary">{selectedUser.note || '용도 미지정'}</Typography.Text>{' '}
                  <Button size="small" type="link" icon={<EditOutlined />} onClick={openNoteModal}>
                    용도 수정
                  </Button>
                </div>
                <Typography.Text strong>현재 권한 (원본)</Typography.Text>
                <List
                  size="small"
                  bordered
                  dataSource={rawGrants}
                  style={{ marginBottom: 24, marginTop: 8 }}
                  renderItem={(g) => <List.Item>{g}</List.Item>}
                />
                <Divider>권한 관리</Divider>
                <Select
                  style={{ width: 240, marginBottom: 12 }}
                  placeholder="데이터베이스 선택"
                  value={grantDb}
                  onChange={setGrantDb}
                  options={databases.map((d) => ({ value: d, label: d }))}
                />
                {grantDb && (
                  <>
                    {/* DB 전체 권한을 테이블 매트릭스보다 먼저, 그리고 매트릭스와 무관하게
                        보여준다. 새로 만든 DB 는 테이블이 0개라 매트릭스가 비는데, 정작 그때가
                        "이 DB 를 통째로 쓰게 해줘야" 하는 시점이기 때문이다. */}
                    <div style={{ marginBottom: 16 }}>
                      <Typography.Text strong>{`${grantDb} 전체 권한 (${grantDb}.*)`}</Typography.Text>
                      <div style={{ marginTop: 8 }}>
                        <Space wrap size={[16, 8]}>
                          {MATRIX_PRIVILEGES.map((p) => {
                            const global = globalPrivileges.has(p);
                            const checkbox = (
                              <Checkbox
                                checked={global || dbLevel.has(p)}
                                disabled={global}
                                onChange={() => toggleDbLevel(p)}
                              >
                                {p}
                              </Checkbox>
                            );
                            return global ? (
                              <Tooltip key={p} title="전역(*.*) 권한으로 이미 부여됨">{checkbox}</Tooltip>
                            ) : (
                              <span key={p}>{checkbox}</span>
                            );
                          })}
                        </Space>
                      </div>
                      <Space style={{ marginTop: 12 }}>
                        <Button type="primary" disabled={!hasDbLevelChanges} onClick={applyDbLevel}>
                          적용
                        </Button>
                        <Button disabled={!hasDbLevelChanges} onClick={() => setDbLevel(new Set(dbLevelInitial))}>
                          취소
                        </Button>
                      </Space>
                      <Typography.Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 0 }}>
                        여기서 준 권한은 이 데이터베이스의 <strong>모든 테이블</strong>에 적용되며, 앞으로 새로 만들어질 테이블에도 자동으로 적용됩니다. 아래 테이블별 권한보다 넓은 범위입니다.
                      </Typography.Paragraph>
                    </div>
                    <Divider>테이블별 권한</Divider>
                    <Table
                      rowKey="name"
                      size="small"
                      dataSource={grantTables}
                      pagination={false}
                      scroll={{ x: true }}
                      sticky
                      columns={[
                        { title: '테이블명', dataIndex: 'name', key: 'name', fixed: 'left' },
                        ...MATRIX_PRIVILEGES.map((p) => ({
                          title: p,
                          key: p,
                          align: 'center',
                          render: (_, t) => {
                            const inherited = inheritedPrivileges.has(p);
                            const checked = inherited || (matrix[t.name] || new Set()).has(p);
                            const checkbox = (
                              <Checkbox
                                checked={checked}
                                disabled={inherited}
                                onChange={() => toggleCell(t.name, p)}
                              />
                            );
                            return inherited ? (
                              <Tooltip title="DB 전체(db.*) 또는 전역(*.*) 권한으로 이미 부여됨">{checkbox}</Tooltip>
                            ) : (
                              checkbox
                            );
                          },
                        })),
                      ]}
                    />
                    <Space style={{ marginTop: 12 }}>
                      <Button type="primary" disabled={!hasPendingChanges} onClick={applyMatrix}>
                        적용
                      </Button>
                      <Button disabled={!hasPendingChanges} onClick={resetMatrix}>
                        취소
                      </Button>
                    </Space>
                    <Typography.Paragraph type="secondary" style={{ marginTop: 8 }}>
                      회색으로 체크되어 비활성화된 칸은 더 넓은 범위로 이미 부여된 항목이라 개별 테이블에서 해제할 수 없습니다. DB 전체 권한이라면 위의 "{grantDb} 전체 권한"에서 해제하고, 전역(*.*) 권한이라면 서버 전체에 영향을 주는 설정이라 이 화면에서 다루지 않습니다.
                    </Typography.Paragraph>
                  </>
                )}
              </>

            <Modal
              title="계정 용도 수정"
              open={noteModalOpen}
              onCancel={() => setNoteModalOpen(false)}
              onOk={submitNote}
              destroyOnClose
            >
              <Form form={noteForm} layout="vertical">
                <Form.Item name="note" label="용도">
                  <Input.TextArea rows={3} placeholder="예: 배치 스크립트용 읽기 전용 계정" />
                </Form.Item>
              </Form>
            </Modal>
          </Content>
        </Layout>
      )}

      <Modal
        title="계정 생성"
        open={createModalOpen}
        onCancel={() => setCreateModalOpen(false)}
        onOk={submitCreateUser}
        destroyOnClose
      >
        <Form form={createForm} layout="vertical" initialValues={{ host: 'localhost' }}>
          <Form.Item name="user" label="계정명" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="host" label="호스트" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="password" label="비밀번호" rules={[{ required: true }]}>
            <Input.Password />
          </Form.Item>
        </Form>
      </Modal>
      {confirmModal}
    </>
  );
}
