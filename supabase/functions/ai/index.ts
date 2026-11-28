// MAS AI Studio: server-side AI. The Gemini key lives only in the GEMINI_API_KEY secret.
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const MODEL = Deno.env.get("GEMINI_MODEL") || "gemini-2.5-flash";
const STORY_COST = 5;
const MAX_STORIES = 10;

async function geminiOnly(prompt: string, temperature = 0.9): Promise<any> {
  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) throw new Error("gemini key missing");
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature, responseMimeType: "application/json", maxOutputTokens: 16000 },
      }),
    });
    if (!r.ok) {
      if (attempt === 0 && (r.status === 429 || r.status >= 500)) { await new Promise((x) => setTimeout(x, 1500)); continue; }
      throw new Error("gemini " + r.status);
    }
    const j = await r.json();
    const t = j?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || "").join("") || "";
    try { return JSON.parse(t); } catch (_) {
      if (attempt === 1) throw new Error("gemini returned invalid json");
    }
  }
}

// Fallback provider (not Google): Groq, OpenAI-compatible. Used only when Gemini fails.
async function groq(prompt: string, temperature = 0.9): Promise<any> {
  const key = Deno.env.get("GROQ_API_KEY");
  if (!key) throw new Error("groq key missing");
  const model = Deno.env.get("GROQ_MODEL") || "openai/gpt-oss-120b";
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: "You output only one valid JSON object, no markdown, no commentary. Arabic text must be real Arabic." },
          { role: "user", content: prompt },
        ],
        temperature: Math.min(temperature, 0.8),
        response_format: { type: "json_object" },
        max_completion_tokens: 6000,
      }),
    });
    if (!r.ok) {
      if (attempt === 0 && (r.status === 429 || r.status >= 500)) { await new Promise((x) => setTimeout(x, 2500)); continue; }
      throw new Error("groq " + r.status);
    }
    const j = await r.json();
    const t = j?.choices?.[0]?.message?.content || "";
    try { return JSON.parse(t); } catch (_) { if (attempt === 1) throw new Error("groq returned invalid json"); }
  }
}

// Gemini first; if it fails (limit, outage, bad JSON) the same prompt goes to the fallback. No points are charged on failure (charging happens only after a full save).
async function gemini(prompt: string, temperature = 0.9): Promise<any> {
  try {
    return await geminiOnly(prompt, temperature);
  } catch (e1) {
    if (!Deno.env.get("GROQ_API_KEY")) throw e1;
    console.log("gemini failed, using fallback:", String((e1 as Error).message));
    try { return await groq(prompt, temperature); }
    catch (e2) { throw new Error(String((e1 as Error).message) + " | " + String((e2 as Error).message)); }
  }
}

const clean = (s: unknown, n: number) => String(s ?? "").slice(0, n);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const jwt = (req.headers.get("Authorization") || "").replace("Bearer ", "");
  const { data: ud } = await admin.auth.getUser(jwt);
  const user = ud?.user;
  if (!user) return json({ error: "unauthorized" }, 401);
  const { data: prof } = await admin.from("profiles").select("id,points,status").eq("id", user.id).single();
  if (!prof || prof.status !== "active") return json({ error: "account_suspended" }, 403);

  let body: any;
  try { body = await req.json(); } catch (_) { return json({ error: "bad_request" }, 400); }
  const action = body.action;

  // simple rate limit: 6 AI calls per minute per user
  const since = new Date(Date.now() - 60_000).toISOString();
  const { count } = await admin.from("activity_logs").select("id", { count: "exact", head: true })
    .eq("actor", user.id).in("action", ["ai_ideas", "ai_story_start", "ai_scene"]).gte("created_at", since);
  if ((count ?? 0) >= 6) return json({ error: "rate_limited" }, 429);

  try {
    if (action === "ideas") {
      await admin.from("activity_logs").insert({ actor: user.id, action: "ai_ideas" });
      const genres = (body.genres || []).slice(0, 3).map((g: string) => clean(g, 30)).join("، ");
      const out = await gemini(
        `اقترح 10 أفكار قصص سينمائية قصيرة ومختلفة${genres ? " من الأنواع: " + genres : ""}. ` +
        `كل فكرة جملتان إلى ثلاث بالعربية الفصحى المبسطة. أرجع JSON فقط بالشكل {"ideas":[{"title":"...","idea":"..."}]} بعشر عناصر بالضبط.`);
      const ideas = (out?.ideas || []).filter((x: any) => x?.idea).slice(0, 10).map((x: any) => ({ title: clean(x.title, 80), idea: clean(x.idea, 500) }));
      if (ideas.length < 5) return json({ error: "ai_failed" }, 502);
      return json({ ideas });
    }

    if (action === "story") {
      const idea = clean(body.idea, 2000).trim();
      const minutes = Math.max(1, Math.min(5, parseInt(body.minutes) || 1));
      const genres = (body.genres || []).slice(0, 3).map((g: string) => clean(g, 30));
      const aspect = body.aspect === "16:9" ? "16:9" : "9:16";
      const style = clean(body.style, 60);
      const details = clean(body.details, 3000);
      if (idea.length < 10) return json({ error: "idea_too_short" }, 400);
      if (prof.points < STORY_COST) return json({ error: "insufficient_points", need: STORY_COST, have: prof.points }, 402);
      // Max 10 stories per user (admins exempt). Checked server-side before anything is created or charged.
      const { data: adm } = await admin.from("admin_roles").select("user_id").eq("user_id", user.id).maybeSingle();
      if (!adm) {
        const { count: owned } = await admin.from("projects").select("id", { count: "exact", head: true }).eq("user_id", user.id);
        if ((owned ?? 0) >= MAX_STORIES) return json({ error: "story_limit", max: MAX_STORIES, have: owned }, 409);
      }
      await admin.from("activity_logs").insert({ actor: user.id, action: "ai_story_start" });

      const sec = [5, 6, 8, 10].includes(parseInt(body.scene_seconds)) ? parseInt(body.scene_seconds) : 5;
      const n = Math.ceil(minutes * 60 / sec);
      const { data: proj } = await admin.from("projects").insert({ user_id: user.id, title: idea.slice(0, 60) }).select().single();
      const { data: story } = await admin.from("stories").insert({
        project_id: proj!.id, user_id: user.id, idea, genres, minutes, scene_seconds: sec, aspect, visual_style: style, details, status: "generating",
      }).select().single();
      const fail = async (msg: string) => {
        // Failed generation leaves nothing behind, so it never uses one of the user's 10 story slots.
        await admin.from("projects").delete().eq("id", proj!.id);
        return json({ error: "ai_failed", detail: msg, charged: false }, 502);
      };

      try {
        // Pass 1: character bible + summary + beat per scene (keeps order and consistency)
        const plan = await gemini(
          `You are a film writer. Create a story plan in JSON.\nIdea: ${idea}\nGenres: ${genres.join(", ")}\nVisual style: ${style}\nExtra details: ${details}\nAspect ${aspect}. Exactly ${n} scenes of ${sec} seconds each.\n` +
          `Return JSON only: {"title":"short Arabic title","summary":"Arabic summary of the whole story","characters":[{"name":"","age":"","look":"","hair_color":"","eye_color":"","clothes":"","personality":"","voice":"","fixed_traits":"","base_prompt":"English image prompt that fully describes this character's fixed appearance"}],"beats":["one Arabic sentence per scene, in story order, exactly ${n} items"]}\n` +
          `Write character fields in Arabic except base_prompt (English). 1 to 5 characters.`, 0.8);
        const chars = (plan?.characters || []).slice(0, 6);
        const beats: string[] = (plan?.beats || []).map((b: any) => clean(b, 400));
        if (!chars.length || beats.length < n) return await fail("plan incomplete");
        const bible = JSON.stringify(chars);

        // Pass 2: scenes in chunks of 12, in parallel, each seeing the whole bible and its own beats
        const chunks: number[][] = [];
        for (let i = 0; i < n; i += 12) chunks.push([i, Math.min(n, i + 12)]);
        const results = await Promise.all(chunks.map(async ([a, b]) => {
          const out = await gemini(
            `You write a film script as scenes. Story summary: ${plan.summary}\nCharacter bible (never change looks, clothes, age or traits): ${bible}\nVisual style: ${style}. Aspect ${aspect}.\n` +
            `Write scenes ${a + 1} to ${b} of ${n}. Beats in order:\n` + beats.slice(a, b).map((x, i) => `${a + i + 1}. ${x}`).join("\n") + "\n" +
            `Return JSON only: {"scenes":[{"idx":number,"description":"Arabic, detailed","image_prompt":"English, include each visible character's base_prompt details, style, framing","animation_prompt":"English, how the image moves over ${sec} seconds","dialogue":"Arabic, REQUIRED, never empty","voice_over":"Arabic, REQUIRED, never empty","sfx":"Arabic suggested sound effects","camera_angle":"English","lighting":"English","camera_movement":"English"}]} with exactly ${b - a} items, idx from ${a + 1} to ${b}.` +
            ` Every scene MUST have a non-empty Arabic dialogue (a short line spoken by a character in the scene, written as "Name: line"; if nobody speaks, a short inner thought or narrator line) and a non-empty Arabic voice_over (one or two narration sentences, about ${sec} seconds when read). Never return empty strings for these two fields.`, 0.8);
          return (out?.scenes || []) as any[];
        }));
        const all = results.flat().filter((s) => s && s.image_prompt && s.description);
        const byIdx = new Map<number, any>();
        for (const s of all) byIdx.set(parseInt(s.idx), s);
        for (let i = 1; i <= n; i++) if (!byIdx.has(i)) return await fail("missing scene " + i);

        // Repair pass: fill any scene that came back with empty dialogue or voice-over.
        const need = [...byIdx.values()].filter((x) => !String(x.dialogue || "").trim() || !String(x.voice_over || "").trim());
        if (need.length) {
          try {
            const fix = await gemini(
              `Character bible: ${bible}\nFor each scene below write a non-empty Arabic "dialogue" (short line spoken by a character, format "Name: line"; or an inner thought/narrator line if nobody speaks) and a non-empty Arabic "voice_over" (1-2 narration sentences, about ${sec} seconds). Scenes: ${JSON.stringify(need.map((x) => ({ idx: parseInt(x.idx), description: x.description })))}\n` +
              `Return JSON only: {"fills":[{"idx":number,"dialogue":"","voice_over":""}]}`, 0.8);
            for (const f of (fix?.fills || [])) {
              const t = byIdx.get(parseInt(f.idx));
              if (t) { if (!String(t.dialogue || "").trim()) t.dialogue = f.dialogue; if (!String(t.voice_over || "").trim()) t.voice_over = f.voice_over; }
            }
          } catch (_) { /* keep going: scenes stay editable */ }
        }
        await admin.from("characters").insert(chars.map((c: any, i: number) => ({
          story_id: story!.id, user_id: user.id, position: i, name: clean(c.name, 80), age: clean(c.age, 40), look: clean(c.look, 600),
          hair_color: clean(c.hair_color, 60), eye_color: clean(c.eye_color, 60), clothes: clean(c.clothes, 400), personality: clean(c.personality, 400),
          voice: clean(c.voice, 200), fixed_traits: clean(c.fixed_traits, 400), base_prompt: clean(c.base_prompt, 800),
        })));
        await admin.from("scenes").insert([...Array(n).keys()].map((k) => {
          const s = byIdx.get(k + 1);
          return {
            story_id: story!.id, user_id: user.id, idx: k + 1, duration_s: sec,
            description: clean(s.description, 1500), image_prompt: clean(s.image_prompt, 1500), animation_prompt: clean(s.animation_prompt, 1000),
            dialogue: clean(s.dialogue, 600), voice_over: clean(s.voice_over, 600), sfx: clean(s.sfx, 300),
            camera_angle: clean(s.camera_angle, 100), lighting: clean(s.lighting, 100), camera_movement: clean(s.camera_movement, 100),
          };
        }));
        // charge only after everything was saved
        const { error: cerr } = await admin.rpc("charge_story", { p_user: user.id, p_story: story!.id });
        if (cerr) {
          await admin.from("scenes").delete().eq("story_id", story!.id);
          await admin.from("characters").delete().eq("story_id", story!.id);
          return await fail("charge failed: " + cerr.message);
        }
        await admin.from("projects").update({ title: clean(plan.title, 80) || proj!.title, updated_at: new Date().toISOString() }).eq("id", proj!.id);
        await admin.from("stories").update({ status: "ready", summary: clean(plan.summary, 3000), updated_at: new Date().toISOString() }).eq("id", story!.id);
        await admin.from("activity_logs").insert({ actor: user.id, action: "story_created", detail: { story: story!.id, scenes: n } });
        return json({ ok: true, story_id: story!.id, project_id: proj!.id, scenes: n, charged: STORY_COST });
      } catch (e) {
        return await fail(String((e as Error).message || e));
      }
    }

    if (action === "scene") {
      await admin.from("activity_logs").insert({ actor: user.id, action: "ai_scene" });
      const { data: sc } = await admin.from("scenes").select("*").eq("id", body.scene_id).eq("user_id", user.id).single();
      if (!sc) return json({ error: "not_found" }, 404);
      const { data: st } = await admin.from("stories").select("*").eq("id", sc.story_id).single();
      const { data: ch } = await admin.from("characters").select("*").eq("story_id", sc.story_id);
      const { data: nb } = await admin.from("scenes").select("idx,description").eq("story_id", sc.story_id).gte("idx", sc.idx - 1).lte("idx", sc.idx + 1);
      const out = await gemini(
        `Rewrite one scene of a film script. Keep story order and character consistency.\nSummary: ${st?.summary}\nCharacter bible: ${JSON.stringify(ch)}\nStyle: ${st?.visual_style}. Aspect ${st?.aspect}.\n` +
        `Neighbor scenes: ${JSON.stringify(nb)}\nCurrent scene ${sc.idx}: ${JSON.stringify(sc)}\nUser instruction: ${clean(body.instruction, 500) || "make a fresh alternative"}\n` +
        `Return JSON only with the same keys: {"description","image_prompt","animation_prompt","dialogue","voice_over","sfx","camera_angle","lighting","camera_movement"}. Arabic for description, dialogue, voice_over, sfx; English for the rest. dialogue and voice_over must NOT be empty.`, 0.9);
      if (!out?.image_prompt || !out?.description) return json({ error: "ai_failed" }, 502);
      const upd = {
        description: clean(out.description, 1500), image_prompt: clean(out.image_prompt, 1500), animation_prompt: clean(out.animation_prompt, 1000),
        dialogue: clean(out.dialogue, 600), voice_over: clean(out.voice_over, 600), sfx: clean(out.sfx, 300),
        camera_angle: clean(out.camera_angle, 100), lighting: clean(out.lighting, 100), camera_movement: clean(out.camera_movement, 100),
        updated_at: new Date().toISOString(),
      };
      await admin.from("scenes").update(upd).eq("id", sc.id);
      return json({ ok: true, scene: { ...sc, ...upd } });
    }
    return json({ error: "unknown_action" }, 400);
  } catch (e) {
    return json({ error: "ai_failed", detail: String((e as Error).message || e) }, 502);
  }
});
