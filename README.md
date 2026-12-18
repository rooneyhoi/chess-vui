# Chess Vui

App web học cờ vua: chơi với máy, xem chấm điểm và nhận xét từng nước, rồi luyện đúng loại lỗi mình hay mắc. Hỗ trợ tiếng Việt, tiếng Anh, tiếng Đức. Ưu tiên màn hình điện thoại (PWA).

Trạng thái: đang phát triển v0.1 (MVP). Đặc tả đầy đủ ở [docs/spec.md](docs/spec.md).

## Chạy thử

```
npm install
npm run dev
```

Các lệnh khác: `npm run typecheck`, `npm test`, `npm run build`.

## Giấy phép

Phát hành theo [GPL-3.0](LICENSE). Mã nguồn: https://github.com/rooneyhoi/chess-vui

## Ghi công

- [Stockfish](https://stockfishchess.org/) và Stockfish.js (GPL-3.0): engine cờ chạy trong trình duyệt.
- [Chessground](https://github.com/lichess-org/chessground) (GPL-3.0): bàn cờ.
- [chess.js](https://github.com/jhlywa/chess.js): luật cờ.
- Dữ liệu khai cuộc và ván đấu của [Lichess](https://database.lichess.org/) (CC0), dùng từ v0.3.

Thông tin giấy phép của từng thư viện cần được kiểm tra lại ở nguồn chính thức mỗi khi nâng phiên bản.
