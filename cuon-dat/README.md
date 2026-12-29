# Cuộn Đất (web)

Game tăng dần (incremental) góc nhìn thứ nhất: cuộn cỏ từng mảnh → đầy giỏ → chạy về chòi → trải lên bản đồ lấy tiền → nâng cấp
(thìa gỗ → dao xúc đất → xẻng phẳng → … → máy cuộn khổng lồ, cuộn keo, máy hút đất, robot tự động).
Toàn bộ đồ họa/âm thanh được tạo bằng code (Three.js + WebAudio), không dùng asset bên ngoài.

## Chạy
    python3 serve.py            # rồi mở http://localhost:8080
(hoặc `npx serve .`, hoặc bất kỳ static server nào — cần http, không mở trực tiếp file://)

### Chơi trên điện thoại
1. Máy tính và điện thoại cùng Wi-Fi.
2. Chạy `python3 serve.py`, script in ra địa chỉ dạng `http://192.168.x.x:8080`.
3. Mở địa chỉ đó trên điện thoại, xoay ngang, bấm **Bắt đầu**.
   - iPhone: Chia sẻ → “Thêm vào MH chính” để chơi toàn màn hình.
   - Mặc định chạy chế độ nhẹ (ít cỏ hơn). Muốn đẹp hơn: thêm `?q=high`; máy yếu: `?q=low`.

## Điều khiển
| | Máy tính | Điện thoại |
|---|---|---|
| Di chuyển | WASD | Cần trái |
| Nhìn | Chuột | Kéo bên phải |
| Cuộn cỏ / dùng kỹ năng | Giữ chuột trái | Giữ nút ⛏️ |
| Chạy | Shift | Nút ⚡ |
| Nhảy | Space | Nút ⤒ |
| Trải cỏ lên bản đồ / lấy thùng robot | E | Nút 🤚 |
| Nhặt robot | R | Nút ♻️ |
| Đổi dụng cụ | 1–4 / lăn chuột | Chạm thanh dụng cụ |
| Cây nâng cấp | Tab hoặc U | Nút 🌳 |
| Bản đồ | M | Nút 🗺️ |
| Âm thanh | N | — |

Tiến trình tự lưu trong trình duyệt (localStorage).
