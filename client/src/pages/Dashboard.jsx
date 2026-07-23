// 선택된 연결의 DB 서버 상태와 프로세스 목록을 5초마다 자동으로 다시 조회해 보여준다.
import { useEffect, useState } from 'react';
import { Row, Col, Card, Statistic, Table, Typography, message, Button, Space } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import api from '../api/client';
import { useConnection } from '../context/ConnectionContext';

const POLL_INTERVAL_MS = 5000;

export default function Dashboard() {
  const { selectedConn } = useConnection();
  const [status, setStatus] = useState(null);
  const [processList, setProcessList] = useState([]);

  const loadStatus = () => {
    if (!selectedConn) return;
    Promise.all([api.get(`/${selectedConn}/status`), api.get(`/${selectedConn}/processlist`)])
      .then(([statusRes, processRes]) => {
        setStatus(statusRes.data);
        setProcessList(processRes.data);
      })
      .catch((err) => message.error(err.message));
  };

  useEffect(() => {
    if (!selectedConn) return undefined;
    loadStatus();
    const timer = setInterval(loadStatus, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedConn]);

  return (
    <div>
      <Space style={{ marginBottom: 8 }}>
        <Typography.Title level={5} style={{ margin: 0 }}>서버 상태 (5초마다 자동 갱신)</Typography.Title>
        <Button icon={<ReloadOutlined />} onClick={loadStatus}>
          새로고침
        </Button>
      </Space>
      <Row gutter={16} style={{ marginBottom: 24 }}>
        <Col span={4}>
          <Card><Statistic title="버전" value={status?.version || '-'} /></Card>
        </Col>
        <Col span={4}>
          <Card><Statistic title="가동 시간(초)" value={status?.uptime ?? 0} /></Card>
        </Col>
        <Col span={4}>
          <Card><Statistic title="연결된 스레드" value={status?.threadsConnected ?? 0} suffix={`/ ${status?.maxConnections ?? '-'}`} /></Card>
        </Col>
        <Col span={4}>
          <Card><Statistic title="실행 중 스레드" value={status?.threadsRunning ?? 0} /></Card>
        </Col>
        <Col span={4}>
          <Card><Statistic title="누적 쿼리 수" value={status?.questions ?? 0} /></Card>
        </Col>
        <Col span={4}>
          <Card><Statistic title="슬로우 쿼리" value={status?.slowQueries ?? 0} /></Card>
        </Col>
      </Row>
      <Typography.Title level={5}>프로세스 목록</Typography.Title>
      <Table
        rowKey="Id"
        size="small"
        dataSource={processList}
        pagination={false}
        scroll={{ x: true }}
        columns={[
          { title: 'ID', dataIndex: 'Id', key: 'Id' },
          { title: '사용자', dataIndex: 'User', key: 'User' },
          { title: '호스트', dataIndex: 'Host', key: 'Host' },
          { title: 'DB', dataIndex: 'db', key: 'db' },
          { title: '명령', dataIndex: 'Command', key: 'Command' },
          { title: '시간(초)', dataIndex: 'Time', key: 'Time' },
          { title: '상태', dataIndex: 'State', key: 'State' },
          { title: 'SQL', dataIndex: 'Info', key: 'Info', ellipsis: true },
        ]}
      />
    </div>
  );
}
