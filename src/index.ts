import express from 'express';
import multer from 'multer';
import dotenv from 'dotenv';
import { z } from 'zod';
import path from 'path';
import fs from 'fs';
import OpenAI from 'openai';

dotenv.config();

const app = express();
const port = Number(process.env.PORT) || 3000;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const ResponseSchema = z.object({
  item: z.string(),
  recommendations: z.array(z.string()).min(2).max(3),
});

const apiKey = process.env.OPENAI_API_KEY as string | undefined;
const openai = new OpenAI({ apiKey: apiKey! });

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

app.post('/analyze', upload.single('photo'), async (req, res) => {
  try {
    if (!apiKey) {
      return res.status(500).json({ error: 'OPENAI_API_KEY is not configured' });
    }

    const file = req.file;
    if (!file) {
      return res.status(400).json({ error: 'No file uploaded with field name "photo"' });
    }

    const base64 = file.buffer.toString('base64');
    const dataUri = `data:${file.mimetype};base64,${base64}`;

    const prompt = "Describe this clothing item (type + color) and suggest 2–3 items that would complement it well.";

    const response = await openai.chat.completions.create({
      model: 'gpt-4o',
      messages: [
        { role: 'system', content: 'You are a helpful fashion assistant.' },
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: dataUri } },
          ] as any,
        },
      ],
      temperature: 0.7,
    });

    const text = response.choices[0]?.message?.content ?? '';

    let itemDesc = '';
    const recs: string[] = [];
    if (text) {
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (lines.length > 0) {
        itemDesc = lines[0] ?? '';
      }
      for (const line of lines.slice(1)) {
        const clean = line.replace(/^[-\d\.)\s]+/, '').trim();
        if (clean) recs.push(clean);
      }
    }

    const candidate = { item: itemDesc, recommendations: recs.slice(0, 3) };
    const parsed = ResponseSchema.safeParse(candidate);
    if (!parsed.success) {
      return res.status(200).json({ item: itemDesc || 'Unknown item', recommendations: recs.slice(0, 3) });
    }

    return res.json(parsed.data);
  } catch (err: any) {
    console.error(err);
    return res.status(500).json({ error: err?.message ?? 'Unknown error' });
  }
});

app.listen(port, () => {
  console.log(`Server running on http://localhost:${port}`);
});
