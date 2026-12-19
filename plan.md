# Kế hoạch: nhận xét dễ hiểu hơn, nhận diện khai cuộc, luyện khai cuộc

Tài liệu này nối tiếp v0.1 (M1–M8 đã xong). Phần A sửa cách giải thích nước đi sai. Phần B thêm dòng nhận diện khai cuộc kèm kịch bản tiếp theo. Phần C thêm chế độ luyện một khai cuộc (một "phong cách") qua nhiều biến thể. Phần B và C tương ứng mục v0.3 trong `docs/spec.md`, được kéo lên làm sớm theo yêu cầu.

## 1. Đánh giá phản hồi

Ví dụ trong phản hồi: "Sai lầm nghiêm trọng (−2.2). Nên đi: a5. Biến tốt nhất: 23. a5 Na8 24. f5 Qe8."

Cả ba điểm bạn nêu đều đúng và đều là lỗi thiết kế của mình, không phải lỗi dữ liệu.

"Nên đi: a5" khó hiểu vì `note.best` chỉ in nước đi ở dạng SAN thô (`a5`), không nói quân nào, từ ô nào, màu nào. Phần Gợi ý đã sửa việc này ở bước 3 và 4 (mô tả bằng lời kèm SAN trong ngoặc) nhưng thẻ nhận xét chưa dùng chung cách đó. Mình đã hỏi ở lượt trước và chưa làm.

"Biến tốt nhất: 23. a5 Na8 24. f5 Qe8" khó hiểu vì `formatLine` in kiểu ghi biên bản cờ: "23." là số nước đi của cả hai bên, "a5" là nước của Trắng, "Na8" là của Đen. Người mới học không đọc được kiểu này. Cách đúng là liệt kê từng bước bằng lời với "Bạn" và "Đối thủ", giống bước 4 của Gợi ý.

Chuyện "nguy cơ" có làm được, nhưng chỉ làm một phần. Hiện câu "Nguy cơ: đối thủ chơi …" chỉ xuất hiện khi một detector nhận ra loại lỗi (treo quân, đòn đánh đôi, ghim, chiếu hết…). Ví dụ của bạn không có `reason`, tức là engine thấy nước đi kém hơn 2,2 điểm nhưng không có mẫu chiến thuật nào được xác nhận trong vài nước tới. Với lỗi kiểu này (thường là lỗi vị trí, dài hạn) mình không nên bịa lý do. Cái làm được và đúng sự thật là: nói đối thủ đáp tốt nhất thế nào (đã có trong dữ liệu engine nhưng chưa được lưu), nói hệ quả đã kiểm chứng trên bàn cờ nếu có (mất quân, bị chiếu, bị chiếu hết), và nếu không có hệ quả cụ thể thì nói thẳng "máy đánh giá thế cờ sau nước này kém hơn khoảng 2,2 tốt, nhưng không thấy một đòn cụ thể nào trong vài nước tới". Nguyên tắc "không chắc thì không gán" của detector được giữ nguyên.

Nhận diện khai cuộc làm được, với dữ liệu có sẵn. Kho `lichess-org/chess-openings` (giấy phép CC0, mình vừa kiểm tra) gồm 5 tệp a–e.tsv, tổng khoảng 395 KB và khoảng 3.870 dòng, mỗi dòng có mã ECO, tên tiếng Anh và chuỗi nước đi. Ví dụ riêng tệp d.tsv có 275 dòng mang tên "Queen's Gambit" (gồm cả nhận, từ chối và các biến thể con). Tên chỉ có tiếng Anh, nên việc dịch sang Việt và Đức là phần tốn công nhất và cần người bản ngữ rà soát.

"Kịch bản tiếp theo và cách đỡ" làm được ở mức vừa phải, cần nói rõ giới hạn. Dữ liệu ECO cho biết những nước tiếp theo nào dẫn tới một khai cuộc có tên, nhưng không có độ phổ biến hay tỉ lệ thắng, nên không xếp hạng được "cái nào tốt nhất". Phần "tốt nhất" phải lấy từ Stockfish (đã có sẵn trong app) và ghi nhãn là "máy đề nghị", không phải "lý thuyết khai cuộc". Lấy tỉ lệ thắng thật cần Lichess Opening Explorer qua mạng, xung đột với chạy offline và có giới hạn request, nên không đưa vào kế hoạch này.

Chế độ luyện một phong cách (Gambit Hậu, Gambit Vua, Phòng thủ Ấn Độ…) làm được và là phần giá trị nhất, nhưng cũng là phần lớn nhất. Bản đầu có thể sinh nội dung hoàn toàn từ dữ liệu ECO (không phải tự soạn), kèm một bước lọc bằng engine để loại các dòng quá yếu. Nội dung soạn tay có giải thích ý tưởng thì để giai đoạn sau và cần một người chơi cờ giỏi kiểm tra.

## 2. Phần A (M9): nhận xét dễ hiểu và nói rõ nguy cơ

Mục tiêu: người học đọc thẻ nhận xét mà không cần biết ký hiệu SAN.

A1. Mô tả "Nên đi" bằng lời. Dùng lại cơ chế mô tả nước của Gợi ý (`describeLine` trong `src/analysis/hints.ts`, `describeStep` trong `src/i18n/hint.ts`): quân nào, màu gì, từ ô nào đến ô nào, ăn quân gì, có chiếu không, kèm SAN trong ngoặc. `describeLine` hiện nhận nước dạng UCI; `MoveAnalysis.bestLine` là SAN, nên cần cho nó đọc được cả SAN (chess.js phát được SAN từ `fenBefore`). Kết quả: "Nên đi: tốt trắng từ A4 đến A5 (a5)."

A2. Thay "Biến tốt nhất" bằng danh sách bước có chủ ngữ, tối đa 3 bước: "Bạn đi … Đối thủ đáp … Bạn đi …". Bỏ hẳn số nước kiểu "23.". Dùng khoá i18n riêng cho ba ngôn ngữ, giữ dạng số nhiều và biến cách tiếng Đức như phần Gợi ý đã làm.

A3. Lưu đường đáp của đối thủ. `DetectorContext.replyPv` đã có khi chấm nước, nhưng `MoveAnalysis` chưa lưu. Thêm trường tuỳ chọn `replyLine` (tối đa 3 nước SAN, sau nước của người chơi). Dữ liệu cũ trong IndexedDB và file sao lưu không có trường này nên giao diện phải chịu được thiếu (bỏ qua câu đó). Không cần nâng `DB_VERSION` vì đây là trường mới của object, không phải store mới.

A4. Hệ quả đã kiểm chứng. Thêm hàm thuần `consequence(fenAfter, replyLine)` trong `src/analysis/` dùng lại `board.ts` (`materialSwing`, `exchangeNet`, `playUci`): trả về những gì thật sự xảy ra trên bàn cờ, gồm quân nào bị ăn và còn bị mất ròng bao nhiêu sau chuỗi đổi, có bị chiếu, có bị chiếu hết. Chỉ khi có hệ quả mới thêm câu "Bạn sẽ mất …". Có thể dùng thêm `observe()` trong `src/analysis/themes.ts` (quân không được bảo vệ, quân bị kẹt, vua chưa nhập thành) trên thế sau chuỗi này, vì các nhận xét đó đã được kiểm chứng sẵn.

A5. Ba trường hợp hiển thị, theo thứ tự ưu tiên. Có `reason` thì giữ câu hiện tại cộng "Nguy cơ" như cũ. Không có `reason` nhưng có hệ quả thì câu "Nguy cơ: đối thủ đáp … và bạn mất …". Không có gì cụ thể thì câu trung thực về điểm số ở trên, cộng "đối thủ đáp tốt nhất là …". Điểm −2,2 giữ nguyên ở tiêu đề.

A6. Kiểm thử. Fixture mới cho từng trường hợp trong ba trường hợp, kiểm tra `tests/i18n.test.ts` (đủ khoá và placeholder ở vi/en/de), kiểm tra dữ liệu cũ không có `replyLine`, và e2e xem thẻ nhận xét ở ba ngôn ngữ. Áp dụng cùng cách mô tả cho màn đáp án của câu đố trong hộp tổng kết (nó dùng `noteSentences`).

Phạm vi: nhỏ đến vừa. Không có dữ liệu mới, không đổi lược đồ lưu trữ. Rủi ro chính: câu tiếng Đức (biến cách) và đảm bảo không viết hệ quả không có thật.

## 3. Phần B (M10): nhận diện khai cuộc, kịch bản tiếp theo

B1. Dữ liệu. Chép 5 tệp TSV vào `data/openings/` kèm `README` ghi nguồn, commit và giấy phép CC0 (không tải lúc build, để build không phụ thuộc mạng). Script `scripts/build-openings.mjs` dùng chess.js phát lại từng dòng, sinh JSON dạng `EPD (4 trường đầu của FEN) → {eco, tên, số nước}`. Dùng EPD thay vì chuỗi nước để nhận ra cả khi đi theo thứ tự nước khác (transposition). Kết quả nạp lười (`import()` động) để không làm chậm lần hiển thị đầu; service worker vẫn precache nên offline dùng được. Kích thước sau nén chưa đo, cần đo khi làm [chưa kiểm chứng].

B2. Nhận diện. Hàm thuần `findOpening(game)` trong `src/openings/`: đi từ nước cuối lùi về đầu, lấy thế gần nhất có trong dữ liệu. Trả về `{eco, tên, số nước tại đó, còn trong sách hay đã ra ngoài}`. Chỉ áp dụng khi ván bắt đầu từ thế chuẩn (ván nhập từ FEN khác thì không nhận diện).

B3. Dòng trạng thái. Dưới dòng trạng thái của bàn cờ thêm một dòng "Khai cuộc: Gambit Hậu, nhận quân (D20)". Khi ra khỏi sách ghi "(đến nước N)" và giữ tên cuối cùng. Một ô chọn "Nhận diện khai cuộc" cạnh ô thanh lợi thế, lưu trong cùng chỗ với các cài đặt khác (localStorage, có trong file sao lưu qua `currentSettings`/`applySettings`). Mặc định bật; đây là tuỳ chọn như bạn yêu cầu.

B4. Dịch tên. Tên có dạng "Họ: biến thể, biến thể con". Dịch theo hai lớp: bảng tên họ khai cuộc (khoảng vài chục họ phổ biến, như Phòng thủ Sicilia, Gambit Hậu, Gambit Vua, Phòng thủ Ấn Độ Vua, Khai cuộc Ý, Ruy Lopez, Phòng thủ Pháp, Caro-Kann, London…) và bảng từ chung (Defense, Attack, Variation, Gambit, Accepted, Declined…). Phần biến thể con còn lại giữ tiếng Anh, có thông báo rõ. Dịch hàng nghìn tên một cách đáng tin cậy là không thực tế; tiếng Việt và Đức cần người bản ngữ rà soát. Có kiểm thử: mọi họ trong bảng phải tồn tại trong dữ liệu, tên không có bản dịch thì rơi về tiếng Anh.

B5. Kịch bản tiếp theo. Một khối thu gọn "Kịch bản tiếp theo" cho thế hiện tại, gồm hai phần có nhãn khác nhau. Phần "Theo sách": các nước tiếp theo dẫn tới một khai cuộc có tên, kèm tên (không xếp hạng, vì dữ liệu không có độ phổ biến). Phần "Máy đề nghị": chuỗi nước tốt nhất khoảng 6 nước của cả hai bên lấy từ `Analyzer.evaluate(fen).pv`, mô tả bằng lời theo từng bên ("Trắng đi …, Đen đáp …"), dùng cùng cách mô tả ở A1. Đây trả lời câu "bên đen và bên trắng đi thế nào là tốt nhất", với giới hạn: đó là ý kiến của engine, không phải lý thuyết.

B6. Kiểm thử. Unit cho `findOpening` (transposition, ra khỏi sách, thế chuẩn khác), kiểm tra dữ liệu sinh ra không rỗng và mọi dòng phát lại hợp lệ, e2e với vài khai cuộc quen thuộc ở ba ngôn ngữ.

Phạm vi: vừa. Rủi ro chính: chất lượng bản dịch và kích thước gói.

## 4. Phần C (M11): luyện khai cuộc theo phong cách

Mục tiêu: chọn một họ khai cuộc (ví dụ Gambit Hậu), chọn bên mình cầm, rồi luyện qua nhiều biến thể cho đến khi thuộc.

C1. Dựng cây từ dữ liệu. Một "phong cách" là mọi dòng có tên cùng họ. Một "thẻ luyện" là một dòng lá, tức một dòng có tên mà không dòng nào có tên dài hơn tiếp nối nó. Danh sách họ hiển thị kèm số dòng, có ô tìm kiếm.

C2. Phiên luyện. Đối thủ (máy) đi theo cây: ở mỗi thế của đối thủ chọn ngẫu nhiên một nhánh con, ưu tiên các thẻ đến hạn ôn. Người chơi phải đi một nước có trong cây; nếu cây có nhiều nước hợp lệ thì nước nào cũng được chấp nhận và có ghi chú "còn nước khác theo sách". Đi ngoài sách thì báo "Không theo sách. Sách đi: … (tên biến)", cho thử lại hoặc xem đáp án, và ghi nhận là trượt thẻ đó. Hết sách thì kết thúc thẻ, hiện tên biến vừa luyện, và có nút "Chơi tiếp với máy" từ thế đó ở trình độ đang chọn (dùng lại luồng ván thường).

C3. Học cho thuần thục. Lưu tiến độ theo từng thẻ: số lần đúng, trượt, lần cuối, hạn ôn kế (hộp Leitner đơn giản: 1, 2, 4, 8 ngày; trượt thì về hộp 1). Cần store mới `drills` trong IndexedDB, nên `DB_VERSION` lên 2 với bước nâng cấp chỉ thêm store, không đụng dữ liệu cũ. File sao lưu nâng version lên 2, vẫn đọc được bản 1. Giao diện hiện "đã thuộc N/M dòng" cho họ đang chọn. Phần này khớp bảng `Review` đã phác trong spec cho v0.2, nên làm sao cho v0.2 tận dụng lại.

C4. Giao diện. Một chế độ riêng ("Luyện khai cuộc") trong Menu hoặc một nút cạnh Ván mới, dùng lại `BoardView`, các nút Lùi/Tiến, và dòng tên khai cuộc của phần B. Gợi ý trong chế độ này cho biết nước theo sách thay vì nước của engine. Không có engine thinking ở các nước trong sách (đi ngay), nên phiên luyện nhanh.

C5. Lọc chất lượng bằng engine. Dòng ECO là dòng có tên, không phải bộ khai cuộc được chọn lọc, nhiều dòng ngắn và có dòng rất hiếm hoặc yếu. Script ngoại tuyến dùng Stockfish (đã có `tests/helpers/nodeTransport.ts`) đánh giá từng nước của phía người học trong mỗi họ và loại dòng mà phía đó mất quá nhiều điểm so với nước tốt nhất. Ngưỡng phải chỉnh theo họ vì gambit vốn chấp nhận mất một ít điểm; con số cụ thể chưa có, cần thử trên Gambit Hậu và Gambit Vua trước. Kết quả lọc ghi vào dữ liệu sinh ra để chạy một lần, không chạy trong app.

C6. Kiểm thử. Unit cho dựng cây và chọn thẻ, cho lịch ôn, cho nâng cấp IndexedDB v1 lên v2 (dữ liệu cũ còn nguyên) và cho sao lưu v1/v2. E2E: luyện đúng một dòng, đi sai một nước, thoát ra chơi tiếp với máy.

Phạm vi: lớn. Rủi ro chính: dòng ECO ngắn nên một số họ ít thẻ thú vị; đối thủ chọn ngẫu nhiên đều nhau chứ không theo mức độ phổ biến.

## 5. Giai đoạn sau (chưa cam kết)

Bộ khai cuộc soạn tay cho vài họ lớn, mỗi biến có giải thích ý tưởng và kế hoạch. Nội dung này phải được người chơi giỏi kiểm tra, và mỗi nước đều chạy qua cổng engine ở C5 trước khi vào app, vì lỗi cờ trong giải thích dạy sai người học. Tích hợp Lichess Opening Explorer (tỉ lệ thắng, độ phổ biến) chỉ làm nếu bạn chấp nhận tính năng cần mạng và giới hạn request, và phải tắt được khi offline.

## 6. Thứ tự và cách làm

Làm theo thứ tự M9 (A), M10 (B), M11 (C). A độc lập và sửa đúng điều bạn đang vướng nên làm trước. B là nền của C (tên khai cuộc, dữ liệu, dịch tên). Mỗi milestone là một commit trên máy, chạy đủ prettier, lint, typecheck, test, build và e2e trên Edge như các milestone trước, cập nhật `CLAUDE.md`, và chỉ push khi bạn yêu cầu.

## 7. Các quyết định đã chốt (2026-12-19)

Cả bốn điểm đều được đồng ý đúng theo đề xuất.

Dịch tên khai cuộc: dịch cấp họ khai cuộc cộng bảng từ chung, giữ biến thể con bằng tiếng Anh và ghi rõ điều đó trong giao diện. Bản dịch tiếng Việt và Đức cần người bản ngữ rà soát (áp dụng cho B4).

Nội dung luyện: bản đầu sinh từ dữ liệu ECO và lọc bằng engine; bộ khai cuộc soạn tay có giải thích để giai đoạn sau (áp dụng cho C1 đến C5 và mục 5).

Nhận diện khai cuộc: mặc định bật, người chơi tắt được bằng ô chọn cạnh ô thanh lợi thế (áp dụng cho B3).

Lichess Opening Explorer qua mạng: không đưa vào. Phần "tốt nhất" trong kịch bản tiếp theo luôn là ý kiến của Stockfish, ghi nhãn "máy đề nghị" (áp dụng cho B5; mục 5 chỉ còn là ý tưởng xa, cần quyết định lại nếu muốn làm).

Phần A (M9) không còn câu hỏi mở nên là việc đầu tiên khi bắt đầu làm. Các điểm còn lại cần xác định lúc làm, không cần quyết trước: ngưỡng lọc engine ở C5 (chỉnh khi thử trên Gambit Hậu và Gambit Vua), kích thước gói dữ liệu khai cuộc ở B1 (đo khi sinh dữ liệu), và danh sách họ khai cuộc được dịch ở B4.

## 8. Tiến độ

Phần A (M9) đã làm xong ngày 2026-12-19, commit cục bộ, chưa push. Khác với kế hoạch ở hai chỗ: A4 chỉ báo mất quân và chiếu hết (chiếu đơn thuần đã nằm trong mô tả nước đi "…, chiếu", không phải là thiệt hại), và `observe()` chưa dùng vì chưa có ca nào cần. Bản dịch tiếng Anh và tiếng Đức của các câu mới cần người bản ngữ rà soát. Phần B (M10) chưa bắt đầu.

Phần B (M10) đã làm xong ngày 2026-12-19, commit cục bộ, chưa push. Số đo: gói dữ liệu 474 KB, khoảng 75 KB sau gzip, tách thành chunk riêng nên không làm chậm lần hiển thị đầu; 3.865 thế cờ, không có thế nào trùng. Trong 149 họ khai cuộc, 14 dòng (12 họ nhỏ, như Blumenfeld Countergambit, Slav Indian) chưa có bản dịch họ và hiện tên tiếng Anh nguyên vẹn; chỉ 238 trên 3.865 tên dịch trọn vẹn, còn lại phần biến thể giữ tiếng Anh như đã chốt. Một hạn chế đã thấy khi chạy thật: danh sách "Theo sách" xếp theo mã ECO nên ở các thế đầu có nhiều nước hiếm (ví dụ Ke2 sau 1.e4 c5) đứng trên nước phổ biến; muốn gọn hơn thì phải thêm số dòng lý thuyết đi qua mỗi nước vào dữ liệu, chưa làm vì kế hoạch ghi rõ là không xếp hạng.

Phần C (M11) đã làm xong ngày 2026-12-19, commit cục bộ, chưa push. Có 2.378 thẻ (dòng không dòng nào nối tiếp, từ 4 nửa nước trở lên) trong 106 họ. Bộ lọc engine (C5) chạy một lần ở độ sâu 14 trên 7.862 thế cờ (khoảng 2,5 phút); ngưỡng mặc định là mất tối đa 60 điểm trăm tốt cho một nước theo sách và không kém hơn 90 ở cuối dòng, với gambit là 130 và 130. Chọn thử trên Gambit Hậu (172 dòng, giữ gần hết cho cả hai bên) và Gambit Vua (127 dòng, Trắng giữ 101, không còn Tumbleweed, Orsini, Paris, Australian). Tính chung Trắng giữ 2.206 và Đen 2.114 trên 2.378 thẻ. Hai điều khác với plan: các họ được gộp theo tên không kể Accepted/Declined (Gambit Hậu từ chối và nhận quân là một họ), và "đã thuộc" nghĩa là thẻ ở hộp 3 trở lên.
