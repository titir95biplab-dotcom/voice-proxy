const https = require("https");

const ANTHROPIC_KEY = process.env.ANTHROPIC_KEY || "";
const PORT = process.env.PORT || 3000;

const SPEC_MAP = [
  {s:"Eye Specialist",       w:["চোখ","চক্ষু","দৃষ্টি","eye","vision","ophth","cataract","দেখতে"]},
  {s:"Cardiologist",         w:["হার্ট","হৃদয়","হৃদ","বুকে","heart","cardiac","bp","pressure","প্রেশার","বুকব্যথা"]},
  {s:"Pediatrician",         w:["শিশু","বাচ্চা","child","baby","infant","kids","pediatric","নবজাতক"]},
  {s:"Orthopedist",          w:["হাড়","গিঁট","জয়েন্ট","হাঁটু","কোমর","পিঠ","bone","joint","knee","ortho","spine"]},
  {s:"Dermatologist",        w:["চর্ম","চামড়া","ত্বক","চুলকানি","র‍্যাশ","skin","derm","allergy","rash","itch"]},
  {s:"Dentist",              w:["দাঁত","দন্ত","মাড়ি","tooth","teeth","dental","dent","gum"]},
  {s:"Diabetologist",        w:["ডায়াবেটিস","সুগার","diabete","sugar","diabetes","থাইরয়েড","thyroid"]},
  {s:"Nephrologist",         w:["কিডনি","মূত্র","প্রস্রাব","kidney","nephro","renal","urine","dialysis"]},
  {s:"Psychiatrist",         w:["মানসিক","বিষণ্নতা","psychi","mental","depression","anxiety","stress","ঘুম"]},
  {s:"ENT Specialist",       w:["নাক","কান","গলা","টনসিল","ent","ear","nose","throat","tonsil","সাইনাস"]},
  {s:"Gynecologist",         w:["মহিলা","স্ত্রী","প্রসব","গর্ভ","মাসিক","মেয়েদের","gynae","women","pregnancy","ডেলিভারি"]},
  {s:"Gastroenterologist",   w:["পেট","হজম","গ্যাস","আলসার","লিভার","gastro","liver","stomach","acidity","এসিডিটি"]},
  {s:"Oncologist",           w:["ক্যান্সার","টিউমার","cancer","tumor","oncol"]},
  {s:"Neurologist",          w:["নিউরো","মাথাব্যথা","প্যারালাইসিস","স্ট্রোক","মৃগী","মাইগ্রেন","neuro","brain","paralysis","stroke","migraine"]},
  {s:"Physiotherapist",      w:["ফিজিও","ফিজিওথেরাপি","physio","therapy","rehabilitation"]},
  {s:"General Physician",    w:["সাধারণ","জ্বর","সর্দি","কাশি","ঠান্ডা","general","fever","cold","cough","flu"]},
];

const http = require("http");

const server = http.createServer((req, res) => {
  // CORS
  res.setHeader("Access-Control-Allow-Origin",  "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS, GET");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return; }

  // Health check
  if (req.method === "GET") {
    res.writeHead(200, {"Content-Type":"application/json"});
    res.end(JSON.stringify({status:"ok", app:"ডাক্তার খুঁজি Voice Proxy"}));
    return;
  }

  if (req.method !== "POST") { res.writeHead(405); res.end(); return; }

  let body = "";
  req.on("data", chunk => { body += chunk; });
  req.on("end", () => {
    try {
      const { text } = JSON.parse(body);
      if (!text) { res.writeHead(400); res.end(JSON.stringify({error:"No text"})); return; }

      const specList = SPEC_MAP.map(m =>
        `${m.s} — Bengali/English keywords: ${m.w.slice(0,5).join(", ")}`
      ).join("\n");

      const systemPrompt = `You are an AI assistant for "ডাক্তার খুঁজি" — a Bengali rural doctor search app.

Extract SPECIALIST TYPE and LOCATION from the user's speech (Bengali, English, or mixed dialect).

Available specialist types (reply with exact English name):
${specList}

Important rules:
- specialty: exact English name from list, or "" if not clearly mentioned
- location: strip Bengali grammatical suffixes (এ, তে, র, এর, কে, য়, দের, তেই) from place names
  Example: "দত্তপুকুরে" → "দত্তপুকুর", "বোলপুরের" → "বোলপুর"
- If user describes a symptom (chest pain → Cardiologist, eye problem → Eye Specialist), map it
- "কোন কোন ডাক্তার বসে" / "কে আছে" / "কোন ডাক্তার আছে" are location queries — extract the place
- Respond ONLY with JSON: {"specialty":"...","location":"..."}`;

      const payload = JSON.stringify({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 150,
        system: systemPrompt,
        messages: [{ role: "user", content: text }]
      });

      const options = {
        hostname: "api.anthropic.com",
        path:     "/v1/messages",
        method:   "POST",
        headers: {
          "Content-Type":      "application/json",
          "x-api-key":         ANTHROPIC_KEY,
          "anthropic-version": "2023-06-01",
          "Content-Length":    Buffer.byteLength(payload)
        }
      };

      const apiReq = https.request(options, apiRes => {
        let data = "";
        apiRes.on("data", c => { data += c; });
        apiRes.on("end", () => {
          try {
            const parsed  = JSON.parse(data);
            const rawText = (parsed.content?.[0]?.text || "{}").replace(/```json|```/g,"").trim();
            const result  = JSON.parse(rawText);
            res.writeHead(200, {"Content-Type":"application/json"});
            res.end(JSON.stringify({
              specialty: result.specialty || "",
              location:  result.location  || ""
            }));
          } catch(e) {
            res.writeHead(200, {"Content-Type":"application/json"});
            res.end(JSON.stringify({specialty:"", location:""}));
          }
        });
      });

      apiReq.on("error", () => {
        res.writeHead(200, {"Content-Type":"application/json"});
        res.end(JSON.stringify({specialty:"", location:""}));
      });

      apiReq.write(payload);
      apiReq.end();

    } catch(e) {
      res.writeHead(400, {"Content-Type":"application/json"});
      res.end(JSON.stringify({error:"Invalid JSON"}));
    }
  });
});

server.listen(PORT, () => {
  console.log(`ডাক্তার খুঁজি Voice Proxy running on port ${PORT}`);
});
