import { describe, expect, it } from "vitest";
import { ALLOWLIST, findUnnamedInputs, stripComments } from "./check-input-labels";

/**
 * Cổng chống hồi quy của Đ-7. Các test dưới đây đóng đúng 4 lớp dương-tính-giả
 * ĐO ĐƯỢC trong đợt đó — bản quét đầu báo 25 chỗ mà 17 chỗ là giả.
 */

const at = (source: string, path = "src/x.tsx") => findUnnamedInputs([{ path, source }]);

describe("findUnnamedInputs — bắt ô thiếu tên", () => {
  it("bắt ModernTextField không có tên", () => {
    expect(at(`<ModernTextField value={v} onChange={f} />`)).toHaveLength(1);
  });

  it("bỏ qua ô có label", () => {
    expect(at(`<ModernTextField label="A" value={v} />`)).toHaveLength(0);
  });

  it("bỏ qua ô có aria-label", () => {
    expect(at(`<ModernTextField aria-label="A" value={v} />`)).toHaveLength(0);
  });

  it("bỏ qua ô có aria-labelledby", () => {
    expect(at(`<ModernTextField aria-labelledby="x" />`)).toHaveLength(0);
  });

  it("bỏ qua select có labelId (cách DUY NHẤT nối nhãn cho select)", () => {
    expect(at(`<ModernTextField select slotProps={{ select: { labelId: "l" } }} />`)).toHaveLength(
      0,
    );
  });

  it("KHÔNG lẫn thẻ tên dài hơn: ModernTextFieldFoo không phải ModernTextField", () => {
    expect(at(`<ModernTextFieldFoo />`)).toHaveLength(0);
  });

  it("`>` trong arrow function không làm hỏng việc tìm mép thẻ", () => {
    expect(
      at(`<ModernTextField sx={{ "&>div": { m: 1 } }} onChange={(e) => f(e)} />`),
    ).toHaveLength(1);
  });

  it("bắt được nhiều thẻ khác loại trong một file", () => {
    expect(at(`<Checkbox />\n<Slider />\n<Radio />\n<Select />`)).toHaveLength(4);
  });

  it("báo đúng số dòng", () => {
    expect(at(`\n\n<Checkbox />`)[0]).toMatchObject({ line: 3, tag: "Checkbox" });
  });
});

/**
 * Lớp dương-tính-giả 1: comment. `MatchingField.tsx` nhắc `<Select>` trong JSDoc
 * và `PieBuilder.tsx` nhắc `<Slider>` — bản quét đầu đếm cả hai.
 */
describe("findUnnamedInputs — bỏ qua comment (lớp FP 1)", () => {
  it("không đếm thẻ nằm trong comment dòng", () => {
    expect(at(`// một <Select> mỗi hàng\nconst x = 1;`)).toHaveLength(0);
  });

  it("không đếm thẻ nằm trong JSDoc", () => {
    expect(
      at(`/**\n * one \`<Select>\` per left row\n * every \`<Slider>\` here\n */`),
    ).toHaveLength(0);
  });

  it("vẫn đếm thẻ THẬT ở dòng sau comment, và số dòng KHÔNG lệch", () => {
    const f = at(`/* <Select> trong comment */\n<Checkbox />`);
    expect(f).toHaveLength(1);
    expect(f[0].line).toBe(2);
  });

  it("không nhầm chuỗi có // thành comment", () => {
    expect(at(`<Checkbox href="https://x.dev" />`)).toHaveLength(1);
  });
});

/**
 * Lớp FP 2: tên lồng trong `slotProps`/`inputProps` — viết `"aria-label":` (dấu
 * hai chấm), khác `aria-label=`. MUI 9 ĐÒI dạng này cho SwitchBase, vì
 * `inputProps` bị bỏ qua ở đó; còn `Select` thì vẫn nhận `inputProps`.
 */
describe("findUnnamedInputs — tên lồng trong slotProps/inputProps (lớp FP 2)", () => {
  it('bỏ qua Checkbox có slotProps={{ input: { "aria-label": … } }}', () => {
    expect(
      at(`<Checkbox slotProps={{ input: { "aria-label": t("k") } }} checked={c} />`),
    ).toHaveLength(0);
  });

  it('bỏ qua Radio có slotProps.input với "aria-labelledby"', () => {
    expect(at(`<Radio slotProps={{ input: { "aria-labelledby": id } }} />`)).toHaveLength(0);
  });

  it("bỏ qua Select có inputProps (dạng này VẪN chạy với Select)", () => {
    expect(at(`<Select inputProps={{ "aria-label": a }} value={v} />`)).toHaveLength(0);
  });

  it("vẫn bắt Checkbox có slotProps nhưng KHÔNG có tên trong đó", () => {
    expect(at(`<Checkbox slotProps={{ input: { min: 1 } }} checked={c} />`)).toHaveLength(1);
  });
});

/** Lớp FP 3+4: thẻ bọc `component="label"` và thân component — qua allowlist. */
describe("findUnnamedInputs — allowlist (lớp FP 3 & 4)", () => {
  it("bỏ qua toàn bộ file nằm trong allowlist", () => {
    const f = at(`<Radio checked={c} />`, "src/app/courses/components/ChoiceOptionCard.tsx");
    expect(f).toHaveLength(0);
  });

  it("allowlist so khớp bất kể dấu gạch chéo hệ điều hành", () => {
    const f = findUnnamedInputs([
      { path: "src\\components\\ModernTextField\\index.tsx", source: `<TextField {...props} />` },
    ]);
    expect(f).toHaveLength(0);
  });

  it("MỌI dòng allowlist phải nêu lý do — không được để trống", () => {
    expect(ALLOWLIST.length).toBeGreaterThan(0);
    for (const row of ALLOWLIST) {
      expect(row.why.trim().length, `allowlist thiếu why: ${row.path}`).toBeGreaterThan(20);
    }
  });
});

describe("stripComments", () => {
  it("giữ nguyên số dòng (nếu xoá dòng thì mọi số dòng báo ra sẽ lệch)", () => {
    const src = `/* a\nb\nc */\nX`;
    expect(stripComments(src).split("\n")).toHaveLength(4);
  });

  it("không đụng tới nội dung chuỗi", () => {
    expect(stripComments(`const s = "/* không phải comment */";`)).toContain("không phải comment");
  });
});

/**
 * Lớp dương-tính-giả 5, ĐO ĐƯỢC trong Đ-7: `<FormControlLabel label="X"
 * control={<Radio/>} />` — tên đến từ THẺ BỌC. Bẫy trong đó: khuôn phổ biến của
 * repo này viết `control=` TRƯỚC `label=`, nên bản dò đầu tiên (chỉ đọc phần
 * trước control) bỏ sót 8 chỗ.
 */
describe("findUnnamedInputs — FormControlLabel bọc ngoài (lớp FP 5)", () => {
  it("bỏ qua khi label đứng TRƯỚC control", () => {
    expect(at(`<FormControlLabel label="A" control={<Checkbox checked={c} />} />`)).toHaveLength(0);
  });

  it("bỏ qua khi label đứng SAU control — khuôn phổ biến của repo này", () => {
    expect(
      at(`<FormControlLabel value="stay" control={<Radio size="small" />} label={t("k")} />`),
    ).toHaveLength(0);
  });

  it("VẪN bắt khi label rỗng — đây là 2 ca thật đã tìm ra (BankManager, QuizEditor)", () => {
    expect(at(`<FormControlLabel control={<Checkbox checked={c} />} label="" />`)).toHaveLength(1);
  });

  it("VẪN bắt khi label={undefined} hoặc label={null}", () => {
    expect(at(`<FormControlLabel control={<Radio />} label={undefined} />`)).toHaveLength(1);
    expect(at(`<FormControlLabel control={<Radio />} label={null} />`)).toHaveLength(1);
  });

  it("KHÔNG nhận vơ một FormControlLabel ở xa phía trên (control đã đóng)", () => {
    const src = `<FormControlLabel label="Xa" control={<Checkbox />} />\n${"\n".repeat(30)}<Radio />`;
    expect(at(src)).toHaveLength(1);
  });
});

/**
 * `InputBase` + `<input>` thuần — THÊM sau khi /verify chạy app thật và bắt được
 * 3 ô vô danh mà bản đầu (chỉ 6 thẻ) bỏ qua: `HeaderSearchBar` (`InputBase`, có
 * ở MỌI trang) và hộp tìm kiếm catalog (`CoursesIndexClient`, 2 `<input>` thuần).
 */
describe("findUnnamedInputs — InputBase và <input> thuần", () => {
  it("bắt InputBase không có tên", () => {
    expect(at(`<InputBase placeholder={t("k")} value={v} />`)).toHaveLength(1);
  });

  it("bỏ qua InputBase có inputProps aria-label (dạng MUI của InputBase)", () => {
    expect(at(`<InputBase inputProps={{ "aria-label": t("k") }} placeholder={p} />`)).toHaveLength(
      0,
    );
  });

  it("bắt <input> thuần không có tên", () => {
    expect(at(`<input name="q" placeholder={t("k")} />`)).toHaveLength(1);
  });

  it("bỏ qua <input> thuần có aria-label", () => {
    expect(at(`<input name="q" aria-label={t("k")} />`)).toHaveLength(0);
  });

  it('MIỄN `type="hidden"` — không phải control', () => {
    expect(at(`<input type="hidden" name="csrf" value={x} />`)).toHaveLength(0);
  });

  it('MIỄN `type="file"` — tên nằm trên cái nút mở nó, không trên input', () => {
    expect(at(`<input type="file" hidden onChange={f} />`)).toHaveLength(0);
  });

  it("KHÔNG lẫn `<input>` với thẻ khác bắt đầu bằng input (vd `<inputFoo>`)", () => {
    expect(at(`<inputFoo />`)).toHaveLength(0);
  });

  it('vẫn bắt `<input type="color">` — nó là control thật', () => {
    expect(at(`<input type="color" value={c} onChange={f} />`)).toHaveLength(1);
  });
});
