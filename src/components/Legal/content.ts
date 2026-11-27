import type { Locale } from "@/contexts/LocaleContext";

// ─── Văn bản pháp lý: Điều khoản dịch vụ + Chính sách bảo mật (D-388) ────────
// Owner yêu cầu 2026-08-15: dựng điều khoản để bảo vệ nền tảng, MIỄN TRỪ trách
// nhiệm về nội dung do giáo viên đăng, và giảm rủi ro pháp lý.
//
// ⚠ ĐÂY LÀ BẢN SOẠN CỦA KỸ THUẬT, KHÔNG PHẢI Ý KIẾN PHÁP LÝ. Trước khi coi là
// ràng buộc, owner cần một luật sư Việt Nam đọc lại — nhất là §14 (giới hạn
// trách nhiệm), §15 (bồi hoàn) và toàn bộ chính sách bảo mật, vì Nghị định
// 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân có yêu cầu riêng mà một bản mẫu chung
// không phủ hết.
//
// Vì sao để ở đây chứ không ở `src/i18n/messages/*`: đây là văn bản của MỘT bề
// mặt, dài, và hai ngôn ngữ phải đứng cạnh nhau — sửa một điều khoản mà quên bản
// dịch kia là rủi ro pháp lý, không phải lỗi hiển thị. Cùng lý do với
// `src/components/Landing/content.ts`.
//
// Vì sao KHÔNG dùng khuôn `.html` như `/help` (D-370): trang trợ giúp có shell
// riêng (rail trái + TOC) và nội dung biên tập theo thời gian; văn bản pháp lý
// thì cần đánh số điều khoản ổn định và đối chiếu song ngữ theo TỪNG điều — cấu
// trúc dữ liệu làm được cả hai, HTML rời thì không kiểm được.

/** Ngày hiệu lực in trên cả hai văn bản. Đổi khi nội dung đổi. */
export const LEGAL_EFFECTIVE_DATE = "2026-11-27";

export interface LegalSection {
  /** Số điều, in trước tiêu đề. */
  number: number;
  heading: string;
  /** Các đoạn văn. Một ý một đoạn. */
  paragraphs: string[];
  /** Gạch đầu dòng, nếu điều đó liệt kê. */
  bullets?: string[];
}

export interface LegalDocument {
  title: string;
  /** Câu dẫn ngay dưới tiêu đề. */
  intro: string;
  effectiveLabel: string;
  sections: LegalSection[];
  /** Ghi chú cuối văn bản. */
  closing: string;
}

export interface LegalCopy {
  terms: LegalDocument;
  privacy: LegalDocument;
}

const VI_TERMS: LegalDocument = {
  title: "Điều khoản dịch vụ",
  intro:
    "Điều khoản này là thoả thuận giữa bạn và Ngôi Nhà Nhỏ về việc sử dụng nền tảng. Bạn tạo tài khoản hoặc sử dụng dịch vụ nghĩa là bạn đã đọc và đồng ý với toàn bộ điều khoản dưới đây.",
  effectiveLabel: "Hiệu lực từ",
  closing:
    "Nếu một điều khoản bị cơ quan có thẩm quyền tuyên vô hiệu, các điều khoản còn lại vẫn giữ nguyên hiệu lực.",
  sections: [
    {
      number: 1,
      heading: "Định nghĩa",
      paragraphs: ["Trong văn bản này, các từ sau được hiểu như sau:"],
      bullets: [
        "“Nền tảng” là website và dịch vụ Ngôi Nhà Nhỏ.",
        "“Giáo viên” là người dùng tạo khoá học, mở lớp và đăng nội dung lên nền tảng.",
        "“Học viên” là người dùng ghi danh và học một khoá học.",
        "“Nội dung của Giáo viên” là mọi bài giảng, đề kiểm tra, video, hình ảnh, tệp và văn bản do Giáo viên tải lên hoặc soạn trên nền tảng.",
        "“Gói dịch vụ” là gói thuê bao Giáo viên đăng ký, kèm số ghế và các công cụ tương ứng.",
      ],
    },
    {
      number: 2,
      heading: "Vai trò của Nền tảng",
      paragraphs: [
        "Ngôi Nhà Nhỏ là công cụ kỹ thuật giúp Giáo viên tự tổ chức việc dạy của mình. Nền tảng KHÔNG phải cơ sở giáo dục, không tuyển sinh, không biên soạn chương trình và không giảng dạy.",
        "Nền tảng không phải một bên trong quan hệ giữa Giáo viên và Học viên. Mọi thoả thuận về học phí, lịch học, chất lượng giảng dạy hay cam kết kết quả là việc riêng giữa hai bên đó.",
        "Nền tảng không kiểm duyệt trước Nội dung của Giáo viên. Việc nội dung xuất hiện trên nền tảng không có nghĩa là nền tảng đã xem, đã thẩm định hay đồng tình với nội dung đó.",
      ],
    },
    {
      number: 3,
      heading: "Tài khoản",
      paragraphs: [
        "Bạn phải cung cấp thông tin chính xác khi đăng ký và giữ thông tin đó cập nhật. Bạn chịu trách nhiệm về mọi hoạt động diễn ra dưới tài khoản của mình.",
        "Bạn tự bảo quản mật khẩu và không chia sẻ tài khoản cho người khác. Khi phát hiện tài khoản bị truy cập trái phép, bạn phải báo cho chúng tôi ngay.",
        "Người chưa đủ tuổi theo quy định pháp luật cần có sự đồng ý của cha mẹ hoặc người giám hộ trước khi sử dụng dịch vụ.",
      ],
    },
    {
      number: 4,
      heading: "Nội dung của Giáo viên và trách nhiệm đi kèm",
      paragraphs: [
        "Giáo viên giữ toàn bộ quyền sở hữu đối với Nội dung của mình. Nền tảng không giành quyền sở hữu nội dung đó.",
        "Giáo viên chịu TOÀN BỘ trách nhiệm về Nội dung mình đăng: tính chính xác, tính hợp pháp, quyền sử dụng hình ảnh và tư liệu, nghĩa vụ thuế phát sinh từ hoạt động dạy học, và mọi cam kết đưa ra với Học viên.",
        "Giáo viên cam đoan rằng mình có đầy đủ quyền đối với Nội dung đã đăng, hoặc đã được phép của chủ sở hữu quyền, và việc đăng tải không xâm phạm quyền của bất kỳ bên thứ ba nào.",
        "Nền tảng KHÔNG chịu trách nhiệm về Nội dung của Giáo viên dưới bất kỳ hình thức nào, bao gồm cả thiệt hại phát sinh từ việc nội dung sai, thiếu, gây hiểu nhầm, vi phạm bản quyền hoặc vi phạm pháp luật.",
      ],
    },
    {
      number: 5,
      heading: "Giấy phép kỹ thuật bạn cấp cho Nền tảng",
      paragraphs: [
        "Để nền tảng có thể vận hành, bạn cấp cho chúng tôi một giấy phép không độc quyền, miễn phí bản quyền, có hiệu lực trong thời gian bạn còn sử dụng dịch vụ, để lưu trữ, sao chép kỹ thuật, chuyển mã, hiển thị và truyền tải Nội dung của bạn tới Học viên mà bạn cho phép.",
        "Giấy phép này chỉ phục vụ việc vận hành dịch vụ. Chúng tôi không bán, không cấp phép lại và không dùng Nội dung của bạn cho mục đích quảng cáo nếu không có sự đồng ý riêng của bạn.",
      ],
    },
    {
      number: 6,
      heading: "Nội dung và hành vi bị cấm",
      paragraphs: ["Bạn không được dùng nền tảng để đăng tải hoặc thực hiện:"],
      bullets: [
        "Nội dung vi phạm pháp luật Việt Nam, xâm phạm an ninh quốc gia hoặc trật tự công cộng.",
        "Nội dung xâm phạm quyền sở hữu trí tuệ, quyền hình ảnh hoặc bí mật đời tư của người khác.",
        "Nội dung khiêu dâm, bạo lực, kỳ thị, quấy rối hoặc gây hại cho trẻ em.",
        "Thông tin sai sự thật gây thiệt hại cho người khác; quảng cáo trá hình; lừa đảo.",
        "Mã độc, dò quét, tấn công, dựng bản sao dịch vụ, hoặc khai thác tự động vượt mức sử dụng bình thường.",
      ],
    },
    {
      number: 7,
      heading: "Gỡ bỏ nội dung và xử lý khiếu nại",
      paragraphs: [
        "Khi nhận được khiếu nại hợp lệ hoặc khi tự phát hiện vi phạm, chúng tôi có quyền gỡ nội dung, khoá khoá học hoặc tạm ngừng tài khoản mà không cần báo trước, trong phạm vi cần thiết để xử lý.",
        "Chủ thể quyền cho rằng nội dung trên nền tảng xâm phạm quyền của mình có thể gửi khiếu nại tới địa chỉ liên hệ ở cuối văn bản, kèm thông tin định danh nội dung, căn cứ quyền và thông tin liên lạc.",
        "Giáo viên bị gỡ nội dung có quyền phản hồi. Chúng tôi khôi phục nội dung nếu khiếu nại được chứng minh là không có căn cứ.",
      ],
    },
    {
      number: 8,
      heading: "Chứng chỉ",
      paragraphs: [
        "Chứng chỉ do nền tảng cấp chỉ xác nhận rằng một Học viên đã hoàn thành một khoá học cụ thể trên nền tảng, theo tiêu chí do chính Giáo viên đặt ra.",
        "Chứng chỉ này KHÔNG phải văn bằng, chứng chỉ quốc gia hay giấy tờ có giá trị pháp lý trong hệ thống giáo dục quốc dân, và không được trình bày như vậy.",
      ],
    },
    {
      number: 9,
      heading: "Gói dịch vụ, ghế và thanh toán",
      paragraphs: [
        "Giá, số ghế và công cụ của từng gói được công bố trên trang bảng giá tại thời điểm đăng ký. Ghế được tính theo số Học viên đang hoạt động trong các lớp có sổ điểm của Giáo viên.",
        "Học viên không phải trả bất kỳ khoản phí nào cho nền tảng. Nếu Giáo viên thu học phí riêng của Học viên, đó là giao dịch giữa hai bên và nền tảng không tham gia.",
        "Thanh toán được thực hiện qua các kênh công bố trên trang thanh toán. Gói đã thanh toán không được hoàn lại, trừ trường hợp pháp luật bắt buộc hoặc lỗi kỹ thuật thuộc về chúng tôi khiến dịch vụ không sử dụng được trong thời gian đáng kể.",
        "Khi gói hết hạn mà chưa gia hạn, bạn có thời gian ân hạn đến hết ngày thứ 7 sau ngày hết hạn (giờ Việt Nam). Trong thời gian này quyền lợi của gói được giữ nguyên. Gia hạn cùng gói trong thời gian ân hạn được tính tiếp từ ngày hết hạn cũ. Hết ân hạn, tài khoản tự chuyển về gói Free; dữ liệu của bạn được giữ nguyên. Chúng tôi gửi thông báo nhắc trước và sau ngày hết hạn. Tài khoản dùng thử do chúng tôi cấp không có thời gian ân hạn.",
        "Chúng tôi có thể thay đổi giá. Thay đổi giá chỉ áp dụng cho kỳ thanh toán tiếp theo và được thông báo trước.",
      ],
    },
    {
      number: 10,
      heading: "Dịch vụ được cung cấp “nguyên trạng”",
      paragraphs: [
        "Dịch vụ được cung cấp theo hiện trạng và theo khả năng sẵn có. Trong phạm vi pháp luật cho phép, chúng tôi không đưa ra bảo đảm nào, dù minh thị hay ngụ ý, về việc dịch vụ không gián đoạn, không lỗi, hay phù hợp với một mục đích cụ thể của bạn.",
        "Chúng tôi có thể tạm ngừng dịch vụ để bảo trì, nâng cấp hoặc xử lý sự cố. Chúng tôi cố gắng báo trước khi việc tạm ngừng là chủ động.",
      ],
    },
    {
      number: 11,
      heading: "Giới hạn trách nhiệm",
      paragraphs: [
        "Trong phạm vi pháp luật cho phép, chúng tôi không chịu trách nhiệm về thiệt hại gián tiếp, ngẫu nhiên hoặc hệ quả, bao gồm mất doanh thu, mất cơ hội, mất uy tín hoặc mất dữ liệu phát sinh từ việc sử dụng hoặc không sử dụng được dịch vụ.",
        "Tổng trách nhiệm của chúng tôi đối với bạn, cho mọi khiếu nại phát sinh trong một sự việc, không vượt quá tổng số tiền bạn đã thanh toán cho chúng tôi trong 12 tháng liền trước thời điểm phát sinh khiếu nại.",
        "Giới hạn này không áp dụng cho những trường hợp mà pháp luật không cho phép giới hạn trách nhiệm.",
      ],
    },
    {
      number: 12,
      heading: "Bồi hoàn",
      paragraphs: [
        "Giáo viên đồng ý bồi hoàn và giữ cho Ngôi Nhà Nhỏ không bị thiệt hại trước mọi khiếu nại, yêu cầu bồi thường, khoản phạt và chi phí hợp lý (kể cả chi phí luật sư) của bên thứ ba phát sinh từ Nội dung của Giáo viên, từ việc Giáo viên vi phạm điều khoản này, hoặc từ quan hệ giữa Giáo viên và Học viên.",
      ],
    },
    {
      number: 13,
      heading: "Sở hữu trí tuệ của Nền tảng",
      paragraphs: [
        "Mã nguồn, giao diện, thương hiệu, logo và tài liệu do chúng tôi tạo ra thuộc quyền sở hữu của Ngôi Nhà Nhỏ. Bạn không được sao chép, phân phối lại, dịch ngược hay tạo sản phẩm phái sinh nếu không có văn bản đồng ý của chúng tôi.",
      ],
    },
    {
      number: 14,
      heading: "Tạm ngừng và chấm dứt",
      paragraphs: [
        "Bạn có thể ngừng sử dụng dịch vụ và yêu cầu xoá tài khoản bất cứ lúc nào.",
        "Chúng tôi có thể tạm ngừng hoặc chấm dứt tài khoản khi bạn vi phạm điều khoản này, khi có yêu cầu của cơ quan nhà nước có thẩm quyền, hoặc khi việc duy trì tài khoản gây rủi ro cho người dùng khác.",
        "Sau khi chấm dứt, chúng tôi giữ dữ liệu trong thời gian hợp lý để xử lý nghĩa vụ pháp lý và tranh chấp, sau đó xoá hoặc ẩn danh hoá.",
      ],
    },
    {
      number: 15,
      heading: "Thay đổi điều khoản",
      paragraphs: [
        "Chúng tôi có thể sửa đổi điều khoản này. Bản sửa đổi được công bố trên trang này kèm ngày hiệu lực mới. Nếu bạn tiếp tục sử dụng dịch vụ sau ngày hiệu lực, bạn được coi là đã chấp nhận bản sửa đổi.",
      ],
    },
    {
      number: 16,
      heading: "Luật áp dụng và giải quyết tranh chấp",
      paragraphs: [
        "Điều khoản này được điều chỉnh bởi pháp luật Việt Nam.",
        "Hai bên ưu tiên giải quyết tranh chấp bằng thương lượng. Nếu không thương lượng được, tranh chấp sẽ được đưa ra Toà án có thẩm quyền tại Việt Nam.",
      ],
    },
  ],
};

const VI_PRIVACY: LegalDocument = {
  title: "Chính sách bảo mật",
  intro:
    "Chính sách này giải thích chúng tôi thu thập dữ liệu gì, dùng vào việc gì, chia sẻ với ai và bạn có những quyền nào đối với dữ liệu của mình.",
  effectiveLabel: "Hiệu lực từ",
  closing:
    "Nếu bạn không đồng ý với chính sách này, vui lòng ngừng sử dụng dịch vụ và liên hệ với chúng tôi để yêu cầu xoá dữ liệu.",
  sections: [
    {
      number: 1,
      heading: "Dữ liệu chúng tôi thu thập",
      paragraphs: ["Chúng tôi chỉ thu thập dữ liệu cần cho việc vận hành dịch vụ:"],
      bullets: [
        "Thông tin tài khoản: họ tên, email, vai trò, ảnh đại diện và các thông tin bạn tự điền vào hồ sơ.",
        "Dữ liệu học tập: khoá học đã ghi danh, tiến độ, bài làm, điểm số, ghi chú và thảo luận.",
        "Dữ liệu thanh toán: gói đã mua, lịch sử giao dịch và mã tham chiếu từ cổng thanh toán. Chúng tôi KHÔNG lưu số thẻ của bạn.",
        "Dữ liệu kỹ thuật: địa chỉ IP, loại trình duyệt, thiết bị và nhật ký truy cập, dùng để bảo mật và khắc phục sự cố.",
      ],
    },
    {
      number: 2,
      heading: "Mục đích sử dụng",
      paragraphs: ["Dữ liệu được dùng để:"],
      bullets: [
        "Cung cấp và duy trì dịch vụ: đăng nhập, hiển thị khoá học, chấm bài, cấp chứng chỉ.",
        "Xử lý thanh toán và quản lý gói dịch vụ.",
        "Bảo đảm an toàn: phát hiện truy cập bất thường, chống gian lận và lạm dụng.",
        "Liên hệ về dịch vụ: xác minh email, thông báo thay đổi quan trọng, hỗ trợ khi bạn yêu cầu.",
        "Cải thiện sản phẩm dựa trên số liệu tổng hợp, không định danh cá nhân.",
      ],
    },
    {
      number: 3,
      heading: "Ai kiểm soát dữ liệu học tập của Học viên",
      paragraphs: [
        "Giáo viên là người quyết định nội dung khoá học, cách đánh giá và ai được vào lớp. Đối với dữ liệu học tập phát sinh trong lớp của mình, Giáo viên là bên kiểm soát; chúng tôi xử lý dữ liệu đó thay cho Giáo viên trong phạm vi vận hành nền tảng.",
        "Học viên muốn chỉnh sửa hoặc xoá dữ liệu học tập trong một lớp cụ thể nên liên hệ trước với Giáo viên phụ trách lớp đó. Bạn vẫn có thể liên hệ chúng tôi nếu không giải quyết được.",
      ],
    },
    {
      number: 4,
      heading: "Chia sẻ dữ liệu",
      paragraphs: [
        "Chúng tôi không bán dữ liệu cá nhân. Dữ liệu chỉ được chia sẻ trong các trường hợp sau:",
      ],
      bullets: [
        "Với nhà cung cấp hạ tầng phục vụ vận hành: lưu trữ cơ sở dữ liệu, lưu trữ tệp, gửi email và cổng thanh toán.",
        "Với Giáo viên phụ trách lớp mà bạn tham gia, trong phạm vi cần cho việc dạy và chấm bài.",
        "Khi có yêu cầu hợp pháp của cơ quan nhà nước có thẩm quyền.",
        "Khi cần để bảo vệ quyền, tài sản hoặc an toàn của người dùng và của chúng tôi.",
      ],
    },
    {
      number: 5,
      heading: "Cookie",
      paragraphs: [
        "Chúng tôi dùng cookie để giữ phiên đăng nhập và ghi nhớ lựa chọn ngôn ngữ. Đây là những cookie cần thiết cho hoạt động của website; tắt chúng sẽ khiến bạn không đăng nhập được.",
      ],
    },
    {
      number: 6,
      heading: "Lưu trữ và thời hạn",
      paragraphs: [
        "Dữ liệu được lưu trong thời gian tài khoản còn hoạt động. Khi bạn yêu cầu xoá tài khoản, chúng tôi xoá hoặc ẩn danh hoá dữ liệu cá nhân trong thời hạn hợp lý, trừ phần phải giữ theo nghĩa vụ pháp luật, ví dụ chứng từ thanh toán.",
        "Dữ liệu có thể được lưu trữ trên máy chủ đặt ngoài lãnh thổ Việt Nam do nhà cung cấp hạ tầng vận hành. Chúng tôi chọn nhà cung cấp có cam kết bảo mật tương ứng.",
      ],
    },
    {
      number: 7,
      heading: "Quyền của bạn",
      paragraphs: ["Đối với dữ liệu cá nhân của mình, bạn có quyền:"],
      bullets: [
        "Xem và yêu cầu bản sao dữ liệu chúng tôi đang giữ.",
        "Yêu cầu sửa dữ liệu sai hoặc chưa đầy đủ.",
        "Yêu cầu xoá dữ liệu và xoá tài khoản.",
        "Rút lại sự đồng ý đã cho, trong phạm vi việc xử lý dựa trên sự đồng ý đó.",
        "Khiếu nại với chúng tôi hoặc với cơ quan có thẩm quyền về cách chúng tôi xử lý dữ liệu.",
      ],
    },
    {
      number: 8,
      heading: "Trẻ em",
      paragraphs: [
        "Nền tảng phục vụ cả người học nhỏ tuổi. Người chưa đủ tuổi theo quy định pháp luật cần có sự đồng ý của cha mẹ hoặc người giám hộ trước khi tạo tài khoản.",
        "Nếu bạn là cha mẹ hoặc người giám hộ và phát hiện con mình đã tạo tài khoản mà chưa được bạn đồng ý, hãy liên hệ với chúng tôi để yêu cầu xoá.",
      ],
    },
    {
      number: 9,
      heading: "An toàn dữ liệu",
      paragraphs: [
        "Chúng tôi mã hoá đường truyền, băm mật khẩu và giới hạn quyền truy cập nội bộ theo vai trò. Không hệ thống nào an toàn tuyệt đối; khi xảy ra sự cố ảnh hưởng đáng kể tới dữ liệu cá nhân, chúng tôi sẽ thông báo cho người bị ảnh hưởng và cơ quan có thẩm quyền theo quy định.",
      ],
    },
    {
      number: 10,
      heading: "Thay đổi chính sách",
      paragraphs: [
        "Chúng tôi có thể cập nhật chính sách này. Bản cập nhật được công bố trên trang này kèm ngày hiệu lực mới. Với thay đổi lớn, chúng tôi sẽ thông báo qua email hoặc trên giao diện.",
      ],
    },
  ],
};

const EN_TERMS: LegalDocument = {
  title: "Terms of service",
  intro:
    "These terms are the agreement between you and Ngôi Nhà Nhỏ about using the platform. Creating an account or using the service means you have read and accepted all of the terms below.",
  effectiveLabel: "Effective from",
  closing:
    "If a competent authority finds any clause invalid, the remaining clauses stay in force.",
  sections: [
    {
      number: 1,
      heading: "Definitions",
      paragraphs: ["In this document:"],
      bullets: [
        "“Platform” means the Ngôi Nhà Nhỏ website and service.",
        "“Teacher” means a user who creates courses, opens classes and publishes content on the platform.",
        "“Learner” means a user who enrols on and studies a course.",
        "“Teacher Content” means every lesson, test, video, image, file and text a Teacher uploads or writes on the platform.",
        "“Plan” means the subscription a Teacher buys, with its seats and tools.",
      ],
    },
    {
      number: 2,
      heading: "What the Platform is",
      paragraphs: [
        "Ngôi Nhà Nhỏ is a technical tool that lets Teachers run their own teaching. The platform is NOT an educational institution: it does not recruit students, does not write curricula and does not teach.",
        "The platform is not a party to the relationship between a Teacher and a Learner. Fees, timetables, teaching quality and any promised outcome are matters between those two parties.",
        "The platform does not review Teacher Content before it appears. Content being on the platform does not mean we have read, checked or endorsed it.",
      ],
    },
    {
      number: 3,
      heading: "Accounts",
      paragraphs: [
        "You must give accurate information when you register and keep it up to date. You are responsible for everything that happens under your account.",
        "Keep your password to yourself and do not share your account. Tell us immediately if you find that someone else has accessed it.",
        "Anyone under the age set by law needs a parent's or guardian's consent before using the service.",
      ],
    },
    {
      number: 4,
      heading: "Teacher Content and who answers for it",
      paragraphs: [
        "Teachers keep full ownership of their Content. The platform claims no ownership of it.",
        "The Teacher is FULLY responsible for the Content they publish: its accuracy, its legality, the right to use any material or likeness in it, any tax arising from their teaching, and every promise they make to Learners.",
        "The Teacher warrants that they hold the rights to the Content they publish, or have the rights holder's permission, and that publishing it infringes nobody else's rights.",
        "The platform accepts NO liability for Teacher Content in any form, including loss caused by content that is wrong, incomplete, misleading, infringing or unlawful.",
      ],
    },
    {
      number: 5,
      heading: "The technical licence you grant us",
      paragraphs: [
        "So the platform can work, you grant us a non-exclusive, royalty-free licence, lasting as long as you use the service, to store, make technical copies of, transcode, display and deliver your Content to the Learners you allow.",
        "This licence exists only to run the service. We do not sell it, do not sub-license it, and do not use your Content for advertising without your separate consent.",
      ],
    },
    {
      number: 6,
      heading: "Prohibited content and conduct",
      paragraphs: ["You may not use the platform to publish or do any of the following:"],
      bullets: [
        "Content that breaks Vietnamese law or harms national security or public order.",
        "Content that infringes intellectual property, image rights or someone's privacy.",
        "Pornographic, violent, discriminatory or harassing content, or content that harms children.",
        "False information that damages others; disguised advertising; fraud.",
        "Malware, scanning, attacks, cloning the service, or automated use beyond normal levels.",
      ],
    },
    {
      number: 7,
      heading: "Takedown and complaints",
      paragraphs: [
        "On a valid complaint, or when we find a breach ourselves, we may remove content, close a course or suspend an account without prior notice, to the extent needed to deal with it.",
        "A rights holder who believes content on the platform infringes their rights may write to the contact address at the end of this document with enough detail to identify the content, the basis of the right, and how to reach them.",
        "A Teacher whose content is removed may respond. We restore content when a complaint turns out to be unfounded.",
      ],
    },
    {
      number: 8,
      heading: "Certificates",
      paragraphs: [
        "A certificate from the platform states only that a Learner finished a specific course on the platform, against criteria the Teacher set.",
        "It is NOT a national diploma or any document with legal standing in the state education system, and must not be presented as one.",
      ],
    },
    {
      number: 9,
      heading: "Plans, seats and payment",
      paragraphs: [
        "Prices, seats and tools for each plan are the ones published on the pricing page at the time you subscribe. A seat is counted per active Learner in a Teacher's classes that have a gradebook.",
        "Learners pay the platform nothing. If a Teacher charges their own students, that is a transaction between them and the platform is not involved.",
        "Payment goes through the channels shown on the payment page. Paid plans are non-refundable, except where the law requires a refund or where a fault on our side left the service unusable for a significant period.",
        "When a plan expires without renewal, you have a grace period until the end of the 7th day after the expiry date (Vietnam time). During this period your plan benefits remain intact. Renewing the same plan during the grace period continues from your previous expiry date. Once the grace period ends, your account moves automatically to the Free plan; your data stays intact. We send reminder notices before and after the expiry date. Trial accounts issued by us do not have a grace period.",
        "We may change prices. A price change applies from the next billing period and is announced beforehand.",
      ],
    },
    {
      number: 10,
      heading: "The service is provided “as is”",
      paragraphs: [
        "The service is provided as it is and as available. To the extent the law allows, we make no warranty, express or implied, that it will be uninterrupted, error-free, or fit for your particular purpose.",
        "We may pause the service for maintenance, upgrades or incident handling. We give notice when the pause is planned.",
      ],
    },
    {
      number: 11,
      heading: "Limitation of liability",
      paragraphs: [
        "To the extent the law allows, we are not liable for indirect, incidental or consequential loss, including lost revenue, lost opportunity, damage to reputation, or lost data arising from use of, or inability to use, the service.",
        "Our total liability to you for all claims arising from one event does not exceed the total amount you paid us in the 12 months immediately before the claim arose.",
        "This limit does not apply where the law does not permit liability to be limited.",
      ],
    },
    {
      number: 12,
      heading: "Indemnity",
      paragraphs: [
        "The Teacher agrees to indemnify and hold Ngôi Nhà Nhỏ harmless against every third-party claim, demand, penalty and reasonable cost (including legal fees) arising from the Teacher's Content, from the Teacher's breach of these terms, or from the relationship between the Teacher and their Learners.",
      ],
    },
    {
      number: 13,
      heading: "Our intellectual property",
      paragraphs: [
        "The source code, interface, brand, logo and documentation we create belong to Ngôi Nhà Nhỏ. You may not copy, redistribute, reverse-engineer or make derivative works from them without our written consent.",
      ],
    },
    {
      number: 14,
      heading: "Suspension and termination",
      paragraphs: [
        "You may stop using the service and ask us to delete your account at any time.",
        "We may suspend or terminate an account when you breach these terms, when a competent authority requires it, or when keeping the account puts other users at risk.",
        "After termination we keep data for a reasonable period to handle legal obligations and disputes, then delete or anonymise it.",
      ],
    },
    {
      number: 15,
      heading: "Changes to these terms",
      paragraphs: [
        "We may amend these terms. An amended version is published on this page with a new effective date. Continuing to use the service after that date counts as accepting it.",
      ],
    },
    {
      number: 16,
      heading: "Governing law and disputes",
      paragraphs: [
        "These terms are governed by the law of Vietnam.",
        "Both sides will try to settle a dispute by negotiation first. Failing that, the dispute goes to a competent court in Vietnam.",
      ],
    },
  ],
};

const EN_PRIVACY: LegalDocument = {
  title: "Privacy policy",
  intro:
    "This policy explains what data we collect, what we use it for, who we share it with, and what rights you have over your own data.",
  effectiveLabel: "Effective from",
  closing:
    "If you do not agree with this policy, please stop using the service and contact us to have your data deleted.",
  sections: [
    {
      number: 1,
      heading: "What we collect",
      paragraphs: ["We collect only what running the service needs:"],
      bullets: [
        "Account details: name, email, role, avatar and anything you add to your profile.",
        "Learning data: courses you enrolled on, progress, submitted work, marks, notes and discussions.",
        "Payment data: the plan you bought, transaction history and the payment gateway's reference. We do NOT store your card number.",
        "Technical data: IP address, browser, device and access logs, used for security and troubleshooting.",
      ],
    },
    {
      number: 2,
      heading: "What we use it for",
      paragraphs: ["We use the data to:"],
      bullets: [
        "Provide and run the service: sign-in, showing courses, marking work, issuing certificates.",
        "Process payments and manage plans.",
        "Keep accounts safe: spotting unusual access, preventing fraud and abuse.",
        "Contact you about the service: email verification, important changes, and support you asked for.",
        "Improve the product using aggregated figures that do not identify anyone.",
      ],
    },
    {
      number: 3,
      heading: "Who controls a Learner's learning data",
      paragraphs: [
        "The Teacher decides the course content, how work is assessed and who joins the class. For the learning data created inside their own class, the Teacher is the controller; we process it on the Teacher's behalf as part of running the platform.",
        "A Learner who wants learning data in a specific class corrected or deleted should contact that class's Teacher first. You can still come to us if that does not resolve it.",
      ],
    },
    {
      number: 4,
      heading: "Sharing",
      paragraphs: ["We do not sell personal data. We share it only:"],
      bullets: [
        "With infrastructure providers that run the service: database hosting, file storage, email delivery and the payment gateway.",
        "With the Teacher of a class you joined, as far as teaching and marking need.",
        "When a competent authority lawfully requires it.",
        "When needed to protect the rights, property or safety of users and of ourselves.",
      ],
    },
    {
      number: 5,
      heading: "Cookies",
      paragraphs: [
        "We use cookies to keep you signed in and to remember your language. These are necessary for the site to work; turning them off means you cannot sign in.",
      ],
    },
    {
      number: 6,
      heading: "Storage and retention",
      paragraphs: [
        "We keep data while the account is active. When you ask us to delete your account we delete or anonymise personal data within a reasonable period, except what the law requires us to keep, such as payment records.",
        "Data may sit on servers outside Vietnam, operated by our infrastructure providers. We choose providers with matching security commitments.",
      ],
    },
    {
      number: 7,
      heading: "Your rights",
      paragraphs: ["Over your own personal data you may:"],
      bullets: [
        "See it and ask for a copy of what we hold.",
        "Ask us to correct anything wrong or incomplete.",
        "Ask us to delete your data and your account.",
        "Withdraw consent you gave, where the processing rests on that consent.",
        "Complain to us, or to the competent authority, about how we handle your data.",
      ],
    },
    {
      number: 8,
      heading: "Children",
      paragraphs: [
        "The platform serves young learners too. Anyone under the age set by law needs a parent's or guardian's consent before creating an account.",
        "If you are a parent or guardian and find that your child created an account without your consent, contact us and we will delete it.",
      ],
    },
    {
      number: 9,
      heading: "Security",
      paragraphs: [
        "We encrypt data in transit, hash passwords and restrict internal access by role. No system is perfectly safe; if an incident significantly affects personal data we will notify the people affected and the competent authority as required.",
      ],
    },
    {
      number: 10,
      heading: "Changes to this policy",
      paragraphs: [
        "We may update this policy. An updated version is published on this page with a new effective date. For significant changes we will tell you by email or in the interface.",
      ],
    },
  ],
};

export const LEGAL_COPY: Record<Locale, LegalCopy> = {
  vi: { terms: VI_TERMS, privacy: VI_PRIVACY },
  en: { terms: EN_TERMS, privacy: EN_PRIVACY },
};
