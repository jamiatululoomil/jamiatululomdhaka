// "আশের (শরহে বেকায়া)" আর "আশের" বা "শরহে বেকায়া" — একই জামাত ধরা হয়।
const clean = (s = "") => s.normalize("NFC").replace(/জামাত|বিভাগ/g, "").replace(/\s+/g, " ").trim();
const parts = (s = "") => {
  const [main, other = ""] = s.split("(");
  return [clean(main), clean(other.replace(")", ""))];
};

export function findClass(classes, name) {
  const [main, other] = parts(name);
  if (!main) return undefined;
  return (
    classes.find((c) => clean(c.name) === clean(name)) ||
    classes.find((c) => parts(c.name)[0] === main) ||
    classes.find((c) => parts(c.name)[1] === main || (other && parts(c.name)[0] === other))
  );
}
