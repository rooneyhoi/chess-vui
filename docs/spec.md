# Chess Vui: Đặc tả sản phẩm (bản nháp 0.2)

Ngày: 14/12/2026

> **[Unverified] Nhãn áp dụng cho toàn bộ tài liệu.** Đây là đề xuất thiết kế, chưa được lập trình hay thử nghiệm. Các ngưỡng, mốc ELO và lựa chọn công nghệ là [Inference]. Giấy phép, giá và thông số thư viện cần kiểm tra lại ở nguồn chính thức trước khi dùng.

## 1. Mục tiêu

App web học cờ vua: chơi với máy, xem chấm điểm và nhận xét từng nước, rồi luyện đúng loại lỗi mình hay mắc.

- **Người dùng:** người mới đến trung cấp (khoảng dưới 1000 đến 1500+ ELO).
- **Ngôn ngữ:** Việt, Anh, Đức.
- **Nền tảng:** web ưu tiên màn hình điện thoại (PWA).
- **Không hứa** mức tăng ELO khi chưa có dữ liệu người dùng.

## 2. Phạm vi

| Bản | Nội dung |
|---|---|
| v0.1 (MVP) | Chơi với máy, chấm từng nước, note theo câu mẫu, gợi ý theo bậc, 3 ngôn ngữ, lưu local, xuất/nhập PGN |
| v0.2 | Xem lại ván, gắn nhãn lỗi, câu đố theo lỗi, ôn lặp lại |
| v0.3 | Thư viện khai cuộc và tàn cuộc, ván kinh điển chọn lọc |
| v0.4 | Nút "Giải thích thêm" bằng LLM, tài khoản và đồng bộ online |

Ngoài phạm vi: đấu người với người, biến thể cờ, app native.

## 3. Luồng sử dụng

1. Chọn ngôn ngữ, trình độ, màu quân.
2. Đi một nước. App chấm và hiện note bên cạnh (trên điện thoại: dưới bàn cờ).
3. Máy đáp lại.
4. Hết ván: xem 3 lỗi nặng nhất, người học tự tìm nước đúng.
5. (v0.2) Nhận bài tập đúng loại lỗi, ôn lại sau vài ngày.

## 4. Tính năng

### 4.1 Đối thủ máy
- Stockfish chạy ở cấu hình yếu đi theo trình độ (`Skill Level`, hoặc `UCI_LimitStrength` + `UCI_Elo`).
- [Unverified] `UCI_Elo` có mức sàn khoảng 1300, nên trình độ thấp hơn cần dùng `Skill Level` hoặc giới hạn độ sâu.
- ELO trong engine không chắc tương đương ELO Lichess hay FIDE.

### 4.2 Chấm nước đi
- Một phiên phân tích đủ mạnh, tách khỏi phiên đối thủ.
- So đánh giá trước và sau nước đi, cùng một góc nhìn (bên vừa đi).

| Xếp loại | Mức sụt (đơn vị tốt), đề xuất |
|---|---|
| Tốt | dưới 0,5 |
| Thiếu chính xác | 0,5 đến dưới 1,0 |
| Sai lầm | 1,0 đến dưới 2,0 |
| Sai lầm nghiêm trọng | từ 2,0 |

- Xử lý riêng điểm chiếu hết (mate) và thế đã thắng hoặc thua rõ.
- Ngưỡng cần chỉnh sau khi thử với người chơi.

### 4.3 Note nhận xét
Ví dụ:

> ❌ **Sai lầm nghiêm trọng** (−3.1)
> Mã ở f3 không còn được bảo vệ.
> Nguy cơ: đối thủ chơi …Qxf3.
> Nên đi: Be2.

- Loại lỗi bản đầu (khoảng 10): treo quân, đổi quân lỗ, bỏ lỡ ăn quân, bị bắt đôi, bị ghim, bị xiên, đòn mở, cho đối thủ chiếu hết, bỏ lỡ chiếu hết, yếu hàng cuối.
- Không nhận diện được lý do: hiện điểm, nước tốt nhất và biến tiếp theo, không gán lý do.

### 4.4 Gợi ý theo bậc
1. Hướng nghĩ.
2. Tô sáng quân nên đi.
3. Mũi tên nước tốt nhất.
4. Tại sao: chiếu 2 đến 4 nước tiếp theo.

### 4.5 Lộ trình học

| ELO (ước lượng) | Trọng tâm | Phụ |
|---|---|---|
| Dưới 1000 | Không treo quân, chiến thuật 1–2 nước | Chiếu hết cơ bản, nguyên tắc khai cuộc |
| 1000–1500 | Chiến thuật, tàn cuộc tốt và xe | 1 khai cuộc cho Trắng, 2 cho Đen |
| Trên 1500 | Kế hoạch trung cuộc, cấu trúc tốt | Khai cuộc sâu, tàn cuộc khó |

## 5. Đa ngôn ngữ

- Mỗi ngôn ngữ một file: `vi.json`, `en.json`, `de.json` (i18next hoặc tương đương).
- Engine và luật trả dữ liệu không phụ thuộc ngôn ngữ; giao diện điền vào câu mẫu.

```json
{"grade":"blunder","delta":-3.1,"reason":"hanging_piece",
 "piece":"N","square":"f3","threat":"Qxf3","best":"Be2"}
```

| Ngôn ngữ | Câu lý do |
|---|---|
| Việt | Mã ở f3 không còn được bảo vệ |
| Anh | Your knight on f3 is undefended |
| Đức | Dein Springer auf f3 ist ungedeckt |

- Ký hiệu Đức đổi chữ cái quân: K, D (hậu), T (xe), L (tượng), S (mã).
- Tiếng Việt: cho chọn kiểu ký hiệu.
- Tên khai cuộc trong dữ liệu Lichess là tiếng Anh; bản Việt và Đức cần dịch và rà soát.

## 6. Kiến trúc

```
Trình duyệt (web tĩnh, PWA)
 ├─ Bàn cờ + giao diện + i18n
 ├─ Luật cờ (chess.js)
 ├─ Stockfish WASM trong Web Worker (đối thủ + chấm)
 ├─ Bộ nhận diện lỗi + câu mẫu
 ├─ Lớp lưu trữ → IndexedDB
 └─ (v0.4) serverless function → LLM API
```

| Thành phần | Đề xuất | Giấy phép |
|---|---|---|
| Engine | `stockfish` (npm), bản lite single-thread, khoảng 7MB | GPL-3.0 |
| Bàn cờ | Chessground | GPL-3.0 |
| Luật cờ | chess.js | [Unverified] BSD-2-Clause |
| Hosting | Vercel, Netlify hoặc Cloudflare Pages | chưa kiểm giới hạn gói miễn phí |

**Giấy phép (đã chốt: mã nguồn mở):** [Inference] đề xuất phát hành toàn bộ repo theo GPL-3.0.

- Thêm file `LICENSE`, ghi công Stockfish, Stockfish.js, Chessground, chess.js và dữ liệu Lichess.
- Trong app có đường dẫn tới mã nguồn đúng với bản đang chạy.
- API key để trong biến môi trường, không đưa vào repo.

## 7. Dữ liệu

| Dữ liệu | Nguồn | Ghi chú |
|---|---|---|
| Khai cuộc | https://github.com/lichess-org/chess-openings | CC0 |
| Câu đố, ván đấu | https://database.lichess.org/ | CC0; lọc một phần, không tải toàn bộ vào app |
| Ván kinh điển | chưa có nguồn đã kiểm | Tự chọn lọc, kiểm giấy phép |
| Tàn cuộc | Syzygy + bài giảng tự soạn | Bảng Syzygy không kèm sẵn trong Stockfish |

Nếu gọi Lichess API: mỗi lần một request; gặp lỗi 429 thì chờ một phút.

## 8. Lưu trữ

- v0.1: IndexedDB; nút xuất và nhập (PGN cho ván cờ, JSON cho hồ sơ).
- Xóa dữ liệu trình duyệt là mất dữ liệu; cần nhắc người dùng xuất file.
- Lưu trữ viết thành lớp riêng để sau này đổi sang DB online (ví dụ Supabase).
- Khi có tài khoản online: xử lý dữ liệu cá nhân, GDPR cho người dùng ở Đức.

```
Profile { id, language, level, color, notation }
Game    { id, date, pgn, engineLevel, result }
Move    { gameId, ply, fen, played, best, delta, grade, reason }
Review  { moveRef, dueDate, attempts, solved }   // v0.2
```

## 9. LLM (v0.4)

- LLM chỉ giải thích; Stockfish chơi và chấm.
- Chỉ gọi khi người dùng bấm "Giải thích thêm".
- App gửi: FEN, nước đã đi, điểm trước và sau, nước tốt nhất, 3–5 nước tiếp, loại lỗi, tên khai cuộc, ngôn ngữ, trình độ.
- Kiểm tra mọi nước đi trong câu trả lời có nằm trong dữ liệu đã gửi; nếu không, hiện câu mẫu.
- API key nằm ở serverless function; cache theo (FEN, nước đi, ngôn ngữ, trình độ); giới hạn lượt mỗi ngày.
- Ghi rõ nội dung do AI tạo.
- [Unverified] LLM có thể giải thích sai dù dữ liệu đúng; hành vi không được bảo đảm.

Giá theo trang tổng hợp, chưa đối chiếu trang chính thức (USD mỗi 1 triệu token vào / ra):

| Model | Giá |
|---|---|
| GPT-5 nano (đời cũ) | 0,05 / 0,40 |
| Gemini 2.5 Flash-Lite | 0,10 / 0,40 |
| Claude Haiku 5.5 | 0,10 / 0,50 |

Chọn model sau khi thử cùng 30 thế cờ bằng cả 3 ngôn ngữ.

## 10. Tiêu chí nghiệm thu v0.1

- Chơi trọn một ván trên điện thoại và máy tính, đúng luật (nhập thành, bắt tốt qua đường, phong cấp, hòa).
- Giao diện vẫn phản hồi khi engine đang tính.
- Mỗi nước của người chơi có xếp loại và note đúng ngôn ngữ đang chọn.
- Đổi ngôn ngữ giữa ván thì note cũ cũng đổi theo.
- Tải lại trang không mất ván đang chơi.
- Xuất PGN rồi nhập lại được.
- Bộ thế cờ mẫu cho mỗi loại lỗi cho kết quả đúng.

## 11. Rủi ro

| Rủi ro | Cách giảm |
|---|---|
| Note gán sai lý do | Bộ thế cờ kiểm thử; không chắc thì không gán |
| Máy chậm, tốn pin | Giới hạn thời gian hoặc độ sâu phân tích |
| Máy yếu đi sai kiểu không giống người | Thử với người chơi, chỉnh mức |
| Thiếu tuân thủ GPL | Công khai repo, giữ đủ LICENSE và ghi công |

## 12. Còn phải quyết

- Miễn phí hay thu phí.
- Ký hiệu nước đi mặc định cho tiếng Việt.
- Có cần chạy offline hoàn toàn ở v0.1 không.
