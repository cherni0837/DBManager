import app from './app.js';

const PORT = process.env.SERVER_PORT || 4000;

app.listen(PORT, '127.0.0.1', () => {
  console.log(`DBManager server listening on http://127.0.0.1:${PORT}`);
});
