/**
 * Đọc độ dài (giây) của một tệp audio ngay tại trình duyệt, bằng cách nạp metadata
 * vào một thẻ `<audio>` rời. Trả **0** khi không đọc được — người gọi hiểu 0 là
 * "chưa biết", không phải "dài 0 giây".
 *
 * Cùng khuôn với `probe-video-height.ts`, và cùng lý do phải là module riêng: đây là
 * mảnh duy nhất của luồng upload cần bộ giải mã media thật. jsdom không bắn
 * `loadedmetadata` lẫn `error` cho `<audio>`, nên mọi test của luồng upload phải chặn
 * đúng mối nối này, nếu không sẽ treo.
 *
 * **Con số này do CLIENT khai, tức là GỢI Ý chứ không phải sự thật.** Nó dùng để hiện
 * ra và để chặn sớm. Đường ASR ghi đè lại bằng `transcription_info.duration` — số đo
 * của chính model, và cũng là thứ Cloudflare tính hạn mức.
 */
export function probeAudioDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const el = document.createElement("audio") as HTMLAudioElement;
    el.preload = "metadata";
    el.onloadedmetadata = () => {
      const d = el.duration;
      // Trình duyệt trả Infinity cho luồng không biết độ dài, và NaN khi metadata
      // hỏng. Cả hai phải hoá 0: ghi chúng xuống DB rồi cộng vào hạn mức là làm
      // hỏng phép kế toán.
      resolve(Number.isFinite(d) && d > 0 ? d : 0);
      URL.revokeObjectURL(el.src);
    };
    el.onerror = () => resolve(0);
    el.src = URL.createObjectURL(file);
  });
}
