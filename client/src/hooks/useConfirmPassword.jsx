import { useCallback, useRef, useState } from 'react';
import { Modal, Form, Input, message, Typography } from 'antd';
import api from '../api/client';

/**
 * 변경 작업(추가/수정/삭제 등) 직전에 비밀번호를 다시 확인받아 1회용 확인 토큰을 발급받는 훅.
 * @returns {{ confirm: () => Promise<string|null>, modal: JSX.Element }} confirm()은 사용자가
 *   올바른 비밀번호를 입력하면 X-Confirm-Token 헤더에 쓸 토큰을, 취소/실패 시 null을 반환한다.
 *   modal은 호출한 컴포넌트의 JSX 트리 어딘가에 렌더링해야 한다.
 */
export function useConfirmPassword() {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [form] = Form.useForm();
  const resolverRef = useRef(null);

  const resolve = (value) => {
    const r = resolverRef.current;
    resolverRef.current = null;
    r?.(value);
  };

  const confirm = useCallback(() => {
    // 이전 confirm() 호출이 아직 응답을 받지 못한 상태로 재호출되면, 그 Promise가 영원히
    // pending으로 남는다. 새 요청을 시작하기 전에 이전 대기 중인 호출을 취소 처리한다.
    if (resolverRef.current) resolve(null);
    setOpen(true);
    return new Promise((resolvePromise) => {
      resolverRef.current = resolvePromise;
    });
  }, []);

  const handleOk = async () => {
    try {
      const { password } = await form.validateFields();
      setLoading(true);
      const res = await api.post('/reauth', { password });
      setOpen(false);
      form.resetFields();
      resolve(res.data.confirmToken);
    } catch (err) {
      if (err?.errorFields) return;
      message.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = () => {
    setOpen(false);
    form.resetFields();
    resolve(null);
  };

  const modal = (
    <Modal
      title="비밀번호 재확인"
      open={open}
      onOk={handleOk}
      onCancel={handleCancel}
      confirmLoading={loading}
      destroyOnClose
      okText="확인"
      cancelText="취소"
    >
      {/* 어떤 비밀번호인지 명시한다. 특히 "계정 생성" 화면은 새 DB 계정의 비밀번호 입력칸과
          이 모달이 동시에 떠 있는 유일한 곳이라, 안내가 없으면 새 계정 비밀번호를 여기에
          넣고 "비밀번호가 올바르지 않습니다"를 보게 된다(실사용 중 발생). */}
      <Typography.Paragraph type="secondary" style={{ marginBottom: 12 }}>
        DB 계정의 비밀번호가 아니라 <strong>DBManager 로그인 비밀번호</strong>입니다.
      </Typography.Paragraph>
      <Form form={form}>
        <Form.Item name="password" rules={[{ required: true, message: '비밀번호를 입력하세요.' }]}>
          <Input.Password autoFocus placeholder="DBManager 로그인 비밀번호" onPressEnter={handleOk} />
        </Form.Item>
      </Form>
    </Modal>
  );

  return { confirm, modal };
}
