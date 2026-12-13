// Dữ liệu giả lập theo đúng cấu trúc 3 tab Sheets của app cũ (không phải số thật).
export const priceCsv = [
  'Mã nội bộ,Tên sản phẩm,Model,Giá gốc,Chiết khấu,Giá cuối,Ngày,Mã CT,Ghi chú',
  'TOSTLR677WIMG,Tủ lạnh Toshiba Inverter 4 cánh 677 lít GR-RF677WI-PMV,GR-RF677WI-PMV,"13,640,000","1,630,000","12,010,000",06/11/2026,TOST11.06.1,Giá lẻ',
  'TOSTLR677WIMG,Tủ lạnh Toshiba Inverter 4 cánh 677 lít GR-RF677WI-PMV,GR-RF677WI-PMV,"13,640,000","2,130,000","11,510,000",13/12/2026,TOST12.13.1,"Lấy từ 5 chiếc — Báo mồm"',
  'ELXEWF1023P5SC,Máy giặt Electrolux cửa trước Inverter 10kg EWF1023P5SC,EWF1023P5SC,"9,900,000","800,000","9,100,000",01/12/2026,ELX12.01.1,Giá lẻ',
  'ELXEWF1023P5SC,Máy giặt Electrolux cửa trước Inverter 10kg EWF1023P5SC,EWF1023P5SC,"9,900,000","1,200,000","8,700,000",01/12/2026,ELX12.01.2,"Gói 3 chiếc\nmỗi đại lý 1 gói"',
  'PANNRBV,Tủ lạnh Panasonic 2 cánh ngăn đá dưới NR-BV331,NR-BV331,"8,000,000",0,"8,000,000",10/12/2026,,Không gửi giá cho khách',
  'SHARPAH,Điều hòa Sharp 1 chiều Inverter 9000BTU AH-X9ZEW,AH-X9ZEW,"7,000,000","600,000","6,400,000",13/12/2026,SH12.13.1,',
  'LOI,Dòng lỗi,LOI,,,abc,,,',
].join('\n');
export const stockCsv = [
  'Mã,Tên,ĐVT,Tồn',
  'TOSTLR677WIMG,Tủ lạnh,Chiếc,12',
  'ELXEWF1023P5SC,Máy giặt,Chiếc,0',
  'SHARPAH,Điều hòa,Bộ,4',
].join('\n');
export const specsCsv = [
  'Mã,Tên,Thông số',
  'TOSTLR677WIMG,Tủ lạnh,"Dung tích 677 lít, làm đá tự động, ngăn đông mềm"',
  'ELXEWF1023P5SC,Máy giặt,"10 kg, UltraMix, hơi nước diệt khuẩn"',
].join('\n');
