// Chạy trước từng tệp e2e (setupFiles trong jest-e2e.json), tức là trước khi Nest khởi động và kịp ghi vào CSDL.
// Script test:e2e không gán cứng CSDL: MYSQL_DATABASE và DATABASE_URL phải được đặt trong môi trường và cùng trỏ
// tới một CSDL có tên kết thúc bằng _e2e. Các tệp e2e nạp .env ở gốc kho bằng dotenv nhưng không ghi đè biến đã có,
// nên thiếu biến thì dừng ở đây thay vì rơi về CSDL phát triển. assertE2EDatabase vẫn kiểm lại CSDL thực tế sau khi kết nối.
function databaseFromUrl(url: string | undefined): string {
  if (!url) {
    return '';
  }

  try {
    return decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));
  } catch {
    return '';
  }
}

const database = process.env.MYSQL_DATABASE ?? '';
const urlDatabase = databaseFromUrl(process.env.DATABASE_URL);

if (!database.endsWith('_e2e') || urlDatabase !== database) {
  throw new Error(
    'E2E safety check failed: set MYSQL_DATABASE and DATABASE_URL to the same database whose name ends with "_e2e" ' +
      `(MYSQL_DATABASE=${database || 'unset'}, DATABASE_URL database=${urlDatabase || 'unset'}).`,
  );
}
