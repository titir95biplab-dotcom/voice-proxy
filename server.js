const https = require("https");
const http  = require("http");

const ANTHROPIC_KEY = process.env.ANTHROPIC_KEY || "";
const PORT = process.env.PORT || 3000;

const SPEC_LIST = [
  "Eye Specialist — চোখ, দৃষ্টি, ঝাপসা, eye, vision, cataract",
  "Cardiologist — হার্ট, বুকে ব্যথা, heart, cardiac, bp, pressure",
  "Pediatrician — শিশু, বাচ্চা, child, baby, kids",
  "Orthopedist — হাড়, জয়েন্ট, হাঁটু, কোমর, bone, knee, ortho",
  "Dermatologist — চর্ম, চামড়া, চুলকানি, skin, allergy, rash",
  "Dentist — দাঁত, মাড়ি, tooth, dental",
  "Diabetologist — ডায়াবেটিস, সুগার, diabetes, sugar, thyroid",
  "Nephrologist — কিডনি, মূত্র, kidney, renal",
  "Psychiatrist — মানসিক, বিষণ্নতা, mental, depression, anxiety",
  "ENT Specialist — নাক, কান, গলা, টনসিল, ear, nose, throat",
  "Gynecologist — মহিলা, স্ত্রী, মেয়েদের, pregnancy, gynae",
  "Gastroenterologist — পেট, হজম, গ্যাস, লিভার, stomach, gastro",
  "Oncologist — ক্যান্সার, টিউমার, cancer, tumor",
  "Neurologist — নিউরো, মাথাব্যথা, স্ট্রোক, neuro, brain, stroke, migraine",
  "Physiotherapist — ফিজিও, physio, therapy, rehab",
  "General Physician — জ্বর, সর্দি, কাশি, fever, cold, cough, GP",
];

const SYSTEM = `You are a voice search assistant for "ডাক্তার খুঁজি" — a Bengali doctor search app for rural India.

Extract SPECIALIST TYPE and LOCATION from the user's spoken query (Bengali, English, or mixed).

Specialists available:
${SPEC_LIST.join("\n")}

Rules:
- specialty: use EXACT English name from list above, or "" if none
- location: the place/area/village name. Strip Bengali case suffixes:
  "দত্তপুকুরে" → "duttapukur", "বোলপুরের" → "bolpur", "সিউড়িতে" → "siuri"
  Return the English/transliterated form of Bengali place names when possible.
- If user asks "কোন কোন ডাক্তার আছে" / "কে বসে" / "কোনো ডাক্তার আছে কি" — these are location queries, extract the place name
- Map symptoms to specialist: chest pain→Cardiologist, eye problem→Eye Specialist, child fever→Pediatrician
- Respond ONLY with JSON: {"specialty":"...","location":"..."}
- No markdown, no explanation`;

const server = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin",  "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return; }

  // Health check / wake-up ping
  if (req.method === "GET") {
    res.writeHead(200, {"Content-Type":"application/json"});
    res.end(JSON.stringify({status:"ok",app:"ডাক্তার খুঁজি Voice Proxy",time:new Date().toISOString()}));
    return;
  }

  if (req.method !== "POST") { res.writeHead(405); res.end(); return; }

  let body = "";
  req.on("data", c => { body += c; });
  req.on("end", () => {
    let text = "";
    try { text = JSON.parse(body).text || ""; } catch(e) {}
    if (!text) {
      res.writeHead(400, {"Content-Type":"application/json"});
      res.end(JSON.stringify({error:"No text", specialty:"", location:""}));
      return;
    }
    if (!ANTHROPIC_KEY) {
      res.writeHead(500, {"Content-Type":"application/json"});
      res.end(JSON.stringify({error:"API key missing", specialty:"", location:""}));
      return;
    }

    const payload = JSON.stringify({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 100,
      system: SYSTEM,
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
  });
});

server.listen(PORT, () => {
  console.log(`✅ ডাক্তার খুঁজি Voice Proxy — port ${PORT}`);
  console.log(`🔑 API key: ${ANTHROPIC_KEY ? "set ✓" : "MISSING ✗"}`);
});
