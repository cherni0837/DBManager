import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// 워크스페이스 실행 시 cwd가 server/ 이므로, 저장소 루트의 .env를 명시적으로 로드한다.
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
