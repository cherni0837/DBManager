// 앱 전체를 감싸 로그인 여부를 확인하고, 미인증이면 children 대신 로그인 폼을 보여준다.
// api 인터셉터가 AUTH_REQUIRED(세션 만료/서버 재시작)를 감지하면 setUnauthorizedHandler로
// 등록해둔 콜백을 통해 언제든 이 화면으로 되돌아온다.
import { useEffect, useState } from 'react';
import { Card, Form, Input, Button, Typography, message } from 'antd';
import api, { setUnauthorizedHandler } from '../api/client';

export default function LoginGate({ children }) {
  const [checked, setChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [form] = Form.useForm();

  useEffect(() => {
    setUnauthorizedHandler(() => setAuthenticated(false));
    api
      .get('/session')
      .then((res) => setAuthenticated(res.data.authenticated))
      .catch(() => setAuthenticated(false))
      .finally(() => setChecked(true));
  }, []);

  const handleLogin = async () => {
    try {
      const values = await form.validateFields();
      setLoading(true);
      await api.post('/login', values);
      form.resetFields();
      setAuthenticated(true);
    } catch (err) {
      if (err?.errorFields) return;
      message.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (!checked) return null;

  if (!authenticated) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', background: '#f0f2f5' }}>
        <Card style={{ width: 360 }}>
          <Typography.Title level={4} style={{ textAlign: 'center' }}>
            DBManager
          </Typography.Title>
          <Form form={form} onFinish={handleLogin}>
            <Form.Item name="password" rules={[{ required: true, message: '비밀번호를 입력하세요.' }]}>
              <Input.Password placeholder="비밀번호" autoFocus />
            </Form.Item>
            <Button type="primary" htmlType="submit" block loading={loading}>
              접속
            </Button>
          </Form>
        </Card>
      </div>
    );
  }

  return children;
}
