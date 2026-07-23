import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { ConfigProvider } from 'antd';
import koKR from 'antd/locale/ko_KR';
import App from './App';
import LoginGate from './components/LoginGate';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ConfigProvider locale={koKR}>
      <LoginGate>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </LoginGate>
    </ConfigProvider>
  </React.StrictMode>,
);
