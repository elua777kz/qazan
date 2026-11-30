import { app } from './app.js';

const PORT = Number(process.env.PORT) || 3000;
app.listen(PORT, () => console.log(`Qazan API: http://localhost:${PORT}/api/health`));

// Непредвиденная ошибка не должна молча ронять сервер
process.on('unhandledRejection', (e) => console.error('unhandledRejection:', e));
