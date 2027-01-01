// "١٩٥٨" -> "1958"
const toLatinDigits = (value) => String(value ?? '')
  .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
  .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));

module.exports = { toLatinDigits };
