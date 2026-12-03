// ছবি ব্রাউজারেই ছোট করা হয়, তাই Firebase Storage লাগে না।
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("ছবিটি পড়া যায়নি। JPG বা PNG ছবি দিন।")); };
    img.src = url;
  });
}

export async function compressImage(file, maxSide, { png = false, maxChars = 700000 } = {}) {
  if (!file.type.startsWith("image/")) throw new Error("শুধু ছবি দেওয়া যাবে।");
  const img = await loadImage(file);
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext("2d");
  if (!png) { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  if (png) {
    const out = canvas.toDataURL("image/png");
    if (out.length <= maxChars) return out;
  } else {
    for (let q = 0.8; q >= 0.4; q -= 0.1) {
      const out = canvas.toDataURL("image/jpeg", q);
      if (out.length <= maxChars) return out;
    }
  }
  throw new Error("ছবিটি অনেক বড়। ছোট মাপের ছবি দিন।");
}
