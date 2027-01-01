import React, { useState } from 'react';
import { Crown, KeyRound, MessageCircleQuestion, MonitorPlay, Music2, X } from 'lucide-react';

const TOPICS = [
  { id: 'spotify', label: 'Spotify / เพลง', icon: Music2 },
  { id: 'customSpotify', label: 'Custom Spotify App', icon: KeyRound },
  { id: 'first', label: '1st Redeem', icon: Crown },
  { id: 'obs', label: 'OBS Overlay', icon: MonitorPlay },
];

const GUIDE_MESSAGES = {
  spotify: [
    '1. ไปที่แท็บ Overview → กด Connect Spotify (ต้องใช้ Spotify Premium และเปิดโปรแกรม Spotify Desktop ค้างไว้)',
    '2. ถ้าไม่ได้ใช้ Spotify หรือติดลิมิต 25 คน สามารถกดใช้แอป Spotify ของตัวเองได้ในแท็บ Settings (ดูหัวข้อ Custom Spotify App) หรือใช้ลิงก์ YouTube แทนได้ทันที',
    '3. ในกล่อง Twitch Channel Points Reward กดสร้างรางวัล หรือเลือก Reward เดิมที่อยากใช้ขอเพลง',
    '4. เมื่อคนดูกดแลกแต้มแล้ววางลิงก์ (หรือพิมพ์ชื่อเพลง) เพลงจะเข้าคิวให้อัตโนมัติครับ!',
  ],
  customSpotify: [
    '1. เข้า developer.spotify.com/dashboard แล้วกด Create app (เลือก Web API)',
    '2. ไปที่แท็บ Settings ของเว็บนี้ → กล่อง Custom Spotify Developer App (Optional) แล้วกด Copy ตรง Spotify Redirect URI',
    '3. นำ Redirect URI (https://twitch-spotify-queue.imm28653.workers.dev/api/spotify/callback) ไปวางในหน้า Settings ของแอป Spotify แล้วกด Save',
    '4. คัดลอก Client ID และ Client Secret จาก Spotify มาวางในแท็บ Settings ของเว็บนี้ → กด Save Custom Spotify App → กลับไปกด Connect Spotify ในแท็บ Overview ได้เลยครับ!',
  ],
  first: [
    '1. ไปที่แท็บ First Redeemer',
    '2. กดปุ่ม เชื่อม EventSub (เพื่อให้ระบบรู้เวลาเริ่ม/จบไลฟ์ และรับการแลกแต้มอัตโนมัติ)',
    '3. เพิ่มชื่อรางวัลแลกแต้มในช่อง Whitelist Words (เช่น "คนแรกเลยล่ะ")',
    '4. ปรับแต่งข้อความ สี ฟอนต์ และเสียงได้ตามชอบ (บันทึกอัตโนมัติ) แล้วกด "ส่งทดสอบแต้ม" เพื่อเช็กผลได้เลย!',
  ],
  obs: [
    '1. Overlay เพลง: กดปุ่ม "Copy OBS URL" มุมขวาบนของเว็บ แล้วเลือกสไตล์ที่ชอบได้ในแท็บ Settings',
    '2. Overlay คนแรก: กดคัดลอกลิงก์ OBS จากกล่องด้านขวาในแท็บ First Redeemer',
    '3. ใน OBS Studio กด + → Browser แล้ววางลิงก์ลงไป (แนะนำขนาด 450x180 สำหรับเพลง และ 600x250 สำหรับคนแรก)',
  ],
};

export default function HelpGuideWidget() {
  const [open, setOpen] = useState(false);
  const [topic, setTopic] = useState('spotify');

  return (
    <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-3">
      {open && (
        <div className="w-[330px] sm:w-[360px] rounded-2xl border border-zinc-700/80 bg-zinc-900 shadow-2xl overflow-hidden animate-slideUpFade">
          {/* Messenger-style header */}
          <div className="bg-gradient-to-r from-spotify-green/20 via-zinc-900 to-twitch-purple/25 border-b border-zinc-800 px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="relative h-8 w-8 rounded-full bg-gradient-to-br from-spotify-green to-twitch-purple flex items-center justify-center text-white">
                <MessageCircleQuestion className="h-4 w-4" />
                <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-spotify-green ring-2 ring-zinc-900" />
              </div>
              <div>
                <p className="text-xs font-bold text-white">คู่มือการใช้งาน (Quick Guide)</p>
                <p className="text-[10px] text-zinc-400">เลือกหัวข้อที่ต้องการดูด้านล่าง</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg p-1 text-zinc-400 hover:text-white hover:bg-zinc-800 transition"
              aria-label="Close guide"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Topic quick-reply chips */}
          <div className="px-3 py-2.5 border-b border-zinc-800/80 bg-zinc-950/60 flex gap-1.5 overflow-x-auto">
            {TOPICS.map((item) => {
              const Icon = item.icon;
              const active = topic === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTopic(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium transition whitespace-nowrap ${
                    active
                      ? 'bg-twitch-purple text-white shadow'
                      : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                  }`}
                >
                  <Icon className="h-3 w-3" />
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* Chat bubbles */}
          <div className="p-3.5 space-y-2.5 max-h-72 overflow-y-auto bg-zinc-950/40">
            <div className="flex justify-end">
              <div className="rounded-2xl rounded-br-sm bg-twitch-purple/90 text-white px-3 py-1.5 text-xs font-medium max-w-[85%]">
                วิธีใช้งาน{' '}
                {topic === 'spotify'
                  ? 'Spotify / ขอเพลง'
                  : topic === 'customSpotify'
                  ? 'ตั้งค่า Custom Spotify App'
                  : topic === 'first'
                  ? 'First Redeemer (คนแรก)'
                  : 'OBS Overlay'}{' '}
                ทำยังไง?
              </div>
            </div>

            {GUIDE_MESSAGES[topic].map((msg, i) => (
              <div key={i} className="flex justify-start">
                <div className="rounded-2xl rounded-bl-sm bg-zinc-800/95 border border-zinc-700/60 text-zinc-100 px-3 py-2 text-xs leading-relaxed max-w-[90%]">
                  {msg}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Floating Messenger-style launcher button */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="group inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-spotify-green to-twitch-purple p-0.5 shadow-xl hover:scale-105 transition"
        title="วิธีใช้งาน (How to use)"
      >
        <span className="flex items-center gap-2 rounded-full bg-zinc-950/90 group-hover:bg-zinc-950/75 px-4 py-2.5 text-xs font-semibold text-white transition">
          <MessageCircleQuestion className="h-4 w-4 text-spotify-green" />
          <span>{open ? 'ปิดคู่มือ' : 'วิธีใช้งาน'}</span>
        </span>
      </button>
    </div>
  );
}

