// 전체 레이아웃(상단바+사이드 메뉴)과 라우팅을 조립한다. 상단바는 연결/DB 선택, 비밀번호
// 변경, 서버 재시작, 로그아웃을 담당한다.
import { useState } from 'react';
import { Layout, Menu, Select, Space, Typography, Button, Modal, Form, Input, message, Popconfirm } from 'antd';
import {
  TableOutlined,
  CodeOutlined,
  ApartmentOutlined,
  DashboardOutlined,
  UserOutlined,
  ShareAltOutlined,
  LockOutlined,
  LogoutOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import { Routes, Route, useNavigate, useLocation, Navigate } from 'react-router-dom';
import { ConnectionProvider, useConnection } from './context/ConnectionContext';
import api from './api/client';
import { useConfirmPassword } from './hooks/useConfirmPassword';
import TableBrowser from './pages/TableBrowser';
import QueryRunner from './pages/QueryRunner';
import SchemaManager from './pages/SchemaManager';
import Dashboard from './pages/Dashboard';
import UserManager from './pages/UserManager';
import ErdViewer from './pages/ErdViewer';

const { Header, Sider, Content } = Layout;

const MENU_ITEMS = [
  { key: '/tables', icon: <TableOutlined />, label: '테이블' },
  { key: '/query', icon: <CodeOutlined />, label: 'SQL 실행기' },
  { key: '/schema', icon: <ApartmentOutlined />, label: '스키마 관리' },
  { key: '/erd', icon: <ShareAltOutlined />, label: 'ERD' },
  { key: '/users', icon: <UserOutlined />, label: '사용자/권한' },
  { key: '/dashboard', icon: <DashboardOutlined />, label: '모니터링' },
];

function ChangePasswordModal({ open, onClose }) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    try {
      const values = await form.validateFields();
      if (values.newPassword !== values.confirmPassword) {
        message.error('새 비밀번호가 일치하지 않습니다.');
        return;
      }
      setLoading(true);
      await api.post('/change-password', {
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      message.success('비밀번호를 변경했습니다.');
      form.resetFields();
      onClose();
    } catch (err) {
      if (err?.errorFields) return;
      message.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal title="비밀번호 변경" open={open} onCancel={onClose} onOk={submit} confirmLoading={loading} destroyOnClose>
      <Form form={form} layout="vertical">
        <Form.Item name="currentPassword" label="현재 비밀번호" rules={[{ required: true }]}>
          <Input.Password />
        </Form.Item>
        <Form.Item name="newPassword" label="새 비밀번호" rules={[{ required: true, min: 8, message: '8자 이상 입력하세요.' }]}>
          <Input.Password />
        </Form.Item>
        <Form.Item name="confirmPassword" label="새 비밀번호 확인" rules={[{ required: true }]}>
          <Input.Password />
        </Form.Item>
      </Form>
    </Modal>
  );
}

function TopBar() {
  const { connections, selectedConn, setSelectedConn, databases, selectedDb, setSelectedDb } = useConnection();
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const { confirm, modal: confirmModal } = useConfirmPassword();

  const handleLogout = async () => {
    await api.post('/logout').catch(() => {});
    window.location.reload();
  };

  // 서버 재시작 요청 직후 /session을 폴링해 서버가 다시 응답하는 순간 페이지를 새로고침한다.
  // 재시작이 실패해 서버가 영영 안 살아나는 경우를 대비해 재시도 횟수에 상한을 둔다.
  const waitForServer = () => {
    const hide = message.loading('서버가 재시작될 때까지 기다리는 중...', 0);
    const MAX_ATTEMPTS = 60; // 1.5초 간격으로 최대 90초까지만 재시도하고, 그래도 안 살아나면 포기
    let attempts = 0;
    const timer = setInterval(() => {
      attempts += 1;
      api
        .get('/session')
        .then(() => {
          clearInterval(timer);
          hide();
          window.location.reload();
        })
        .catch(() => {
          if (attempts >= MAX_ATTEMPTS) {
            clearInterval(timer);
            hide();
            message.error('서버가 응답하지 않습니다. 서버가 정상적으로 재시작됐는지 확인해주세요.');
          }
        });
    }, 1500);
  };

  const handleRestart = async () => {
    const token = await confirm();
    if (!token) return;
    try {
      await api.post('/restart', {}, { headers: { 'X-Confirm-Token': token } });
      message.success('서버 재시작을 요청했습니다.');
      waitForServer();
    } catch (err) {
      message.error(err.message);
    }
  };

  return (
    <Header style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
      <Typography.Title level={4} style={{ color: '#fff', margin: 0, marginRight: 24 }}>
        DBManager
      </Typography.Title>
      <Space style={{ flex: 1 }}>
        <Select
          style={{ width: 200 }}
          placeholder="연결 선택"
          value={selectedConn}
          onChange={setSelectedConn}
          options={connections.map((c) => ({ value: c.id, label: c.name }))}
        />
        <Select
          style={{ width: 200 }}
          placeholder="데이터베이스 선택"
          value={selectedDb}
          onChange={setSelectedDb}
          options={databases.map((d) => ({ value: d, label: d }))}
        />
      </Space>
      <Space>
        <Popconfirm title="서버를 재시작할까요? 재시작 동안 잠시 접속이 끊깁니다." onConfirm={handleRestart}>
          <Button icon={<ReloadOutlined />}>서버 재시작</Button>
        </Popconfirm>
        <Button icon={<LockOutlined />} onClick={() => setPasswordModalOpen(true)}>
          비밀번호 변경
        </Button>
        <Button icon={<LogoutOutlined />} onClick={handleLogout}>
          로그아웃
        </Button>
      </Space>
      <ChangePasswordModal open={passwordModalOpen} onClose={() => setPasswordModalOpen(false)} />
      {confirmModal}
    </Header>
  );
}

function AppLayout() {
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <TopBar />
      <Layout>
        <Sider width={200} theme="light">
          <Menu
            mode="inline"
            selectedKeys={[location.pathname]}
            items={MENU_ITEMS}
            onClick={({ key }) => navigate(key)}
            style={{ height: '100%' }}
          />
        </Sider>
        <Content style={{ padding: 24, background: '#fff', overflow: 'auto' }}>
          <Routes>
            <Route path="/" element={<Navigate to="/tables" replace />} />
            <Route path="/tables" element={<TableBrowser />} />
            <Route path="/query" element={<QueryRunner />} />
            <Route path="/schema" element={<SchemaManager />} />
            <Route path="/erd" element={<ErdViewer />} />
            <Route path="/users" element={<UserManager />} />
            <Route path="/dashboard" element={<Dashboard />} />
          </Routes>
        </Content>
      </Layout>
    </Layout>
  );
}

export default function App() {
  return (
    <ConnectionProvider>
      <AppLayout />
    </ConnectionProvider>
  );
}
