// 선택된 DB의 테이블/컬럼/외래키 관계를 dagre로 자동 배치한 ERD 그래프로 보여준다.
import { useEffect, useMemo, useState } from 'react';
import { ReactFlow, Background, Controls } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import dagre from 'dagre';
import { Typography, message, Empty, Button, Space } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import api from '../api/client';
import { useConnection } from '../context/ConnectionContext';

const NODE_WIDTH = 220;
const ROW_HEIGHT = 22;
const HEADER_HEIGHT = 32;

function TableNode({ data }) {
  return (
    <div style={{ border: '1px solid #91caff', borderRadius: 6, background: '#fff', width: NODE_WIDTH, overflow: 'hidden' }}>
      <div style={{ background: '#1677ff', color: '#fff', padding: '4px 8px', fontWeight: 600 }}>{data.name}</div>
      {data.columns.map((col) => (
        <div
          key={col.name}
          style={{
            padding: '2px 8px',
            fontSize: 12,
            display: 'flex',
            justifyContent: 'space-between',
            borderBottom: '1px solid #f0f0f0',
            background: col.key === 'PRI' ? '#fffbe6' : undefined,
          }}
        >
          <span>{col.key === 'PRI' ? '🔑 ' : ''}{col.name}</span>
          <span style={{ color: '#999' }}>{col.type}</span>
        </div>
      ))}
    </div>
  );
}

const nodeTypes = { table: TableNode };

/** dagre로 테이블(노드)과 FK 관계(엣지)를 자동 배치한다. 노드 높이는 컬럼 수에 비례하게
 * 계산해 겹치지 않도록 한다. */
function layout(tables, relations) {
  const g = new dagre.graphlib.Graph();
  g.setGraph({ rankdir: 'LR', nodesep: 40, ranksep: 80 });
  g.setDefaultEdgeLabel(() => ({}));

  for (const table of tables) {
    const height = HEADER_HEIGHT + table.columns.length * ROW_HEIGHT;
    g.setNode(table.name, { width: NODE_WIDTH, height });
  }
  for (const rel of relations) {
    if (g.hasNode(rel.from) && g.hasNode(rel.to)) g.setEdge(rel.from, rel.to);
  }
  dagre.layout(g);

  const nodes = tables.map((table) => {
    const pos = g.node(table.name);
    return {
      id: table.name,
      type: 'table',
      position: { x: pos.x - NODE_WIDTH / 2, y: pos.y - pos.height / 2 },
      data: table,
    };
  });

  const edges = relations.map((rel, idx) => ({
    id: `${rel.from}-${rel.fromColumn}-${rel.to}-${rel.toColumn}-${idx}`,
    source: rel.from,
    target: rel.to,
    label: `${rel.fromColumn} → ${rel.toColumn}`,
    animated: false,
  }));

  return { nodes, edges };
}

export default function ErdViewer() {
  const { selectedConn, selectedDb } = useConnection();
  const [erd, setErd] = useState(null);

  const loadErd = () => {
    if (!selectedConn || !selectedDb) return;
    api
      .get(`/${selectedConn}/${encodeURIComponent(selectedDb)}/erd`)
      .then((res) => setErd(res.data))
      .catch((err) => message.error(err.message));
  };

  useEffect(() => {
    loadErd();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedConn, selectedDb]);

  const { nodes, edges } = useMemo(() => {
    if (!erd || erd.tables.length === 0) return { nodes: [], edges: [] };
    return layout(erd.tables, erd.relations);
  }, [erd]);

  return (
    <div style={{ height: 'calc(100vh - 180px)' }}>
      <Space style={{ marginBottom: 8 }}>
        <Typography.Title level={5} style={{ margin: 0 }}>ERD - {selectedDb}</Typography.Title>
        <Button icon={<ReloadOutlined />} onClick={loadErd}>
          새로고침
        </Button>
      </Space>
      {!erd || erd.tables.length === 0 ? (
        <Empty description="표시할 테이블이 없습니다" style={{ marginTop: 80 }} />
      ) : (
        <div style={{ height: '100%', border: '1px solid #f0f0f0' }}>
          <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView>
            <Background />
            <Controls />
          </ReactFlow>
        </div>
      )}
    </div>
  );
}
