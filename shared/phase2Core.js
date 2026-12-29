export const DEFAULT_GEMINI_MODEL = 'gemini-helium';
export const DEFAULT_CF_AI_MODEL = '@cf/google/gemma-4-26b-a4b-it';
export const DEFAULT_CF_WHISPER_MODEL = '@cf/openai/whisper-large-v3-turbo';
export const CHLOE_BIRTH_DATE = '2026-08-26';

export const BANNED_REMEDY_TERMS = [
  '開奶茶',
  '七星茶',
  '通便藥',
  '溝稀奶粉',
  '溝稀',
];

export const CONTEXT_PILLS = [
  { id: 'just_fed', labelZh: '剛飲奶', emoji: '🍼' },
  { id: 'diaper_pending', labelZh: '未換片', emoji: '💧' },
  { id: 'sleepy_time', labelZh: '想瞓覺', emoji: '😴' },
  { id: 'vaccine_48h', labelZh: '48h內打咗針', emoji: '💉' },
  { id: 'just_burped', labelZh: '剛掃風', emoji: '💨' },
];

export const RED_FLAG_ITEMS = [
  { id: 'fever_38', labelZh: '發燒 ≥ 38.0°C' },
  { id: 'projectile_or_bilious_vomit', labelZh: '噴射性或黃綠色嘔吐' },
  { id: 'blood_or_clay_stool', labelZh: '血便或陶土色便' },
  { id: 'milk_drop_30pct', labelZh: '奶量急跌 > 30%' },
  { id: 'wet_diapers_low', labelZh: '有效濕尿片 < 5 片/日' },
  { id: 'lethargic_unresponsive', labelZh: '異常嗜睡難喚醒' },
  { id: 'high_pitched_cry', labelZh: '異常尖聲持續哭鬧' },
];

const CONTEXT_PILL_MAP = new Map(CONTEXT_PILLS.map((p) => [p.id, p]));
const RED_FLAG_MAP = new Map(RED_FLAG_ITEMS.map((r) => [r.id, r]));

export const MAX_FRAMES = 4;
export const MAX_FRAME_BASE64_LEN = 360_000; // ~270 KB binary JPEG
export const MAX_AUDIO_BASE64_LEN = 1_900_000; // ~1.4 MB compressed audio

export const ANALYZE_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    headlineZh: {
      type: 'string',
      description: '簡潔重點標題（香港繁體中文，10-20字）',
    },
    innerVoiceZh: {
      type: 'string',
      description: '以 4 個月大女嬰嵐嵐口吻嘅港式廣東話心聲（如觸發紅旗必須回傳空字串 ""）',
    },
    audioObservationZh: {
      type: 'string',
      description: '對音訊語調、喊聲節奏或靜音狀態的客觀描述；如無音訊請註明「未附帶音訊」',
    },
    visualObservationZh: {
      type: 'string',
      description: '對關鍵截圖與微表情時間線的客觀描述',
    },
    topCauses: {
      type: 'array',
      description: '最可能原因 1 至 3 項（probabilityPct 總和約 100）',
      minItems: 1,
      maxItems: 3,
      items: {
        type: 'object',
        properties: {
          labelZh: { type: 'string' },
          probabilityPct: { type: 'number' },
          rationaleZh: { type: 'string' },
        },
        required: ['labelZh', 'probabilityPct', 'rationaleZh'],
      },
    },
    careStepsZh: {
      type: 'array',
      description: '2 至 4 項安全實用的安撫／照顧或求醫準備建議（嚴禁任何偏方）',
      minItems: 2,
      maxItems: 4,
      items: { type: 'string' },
    },
    redFlagTriggered: {
      type: 'boolean',
      description: '若有任何紅旗症狀（發燒>=38°C、噴射/黃綠嘔吐、血便/陶土色便、奶量急跌>30%、濕片<5、異常嗜睡、異常尖聲哭鬧）必須設為 true',
    },
    redFlagReasonsZh: {
      type: 'array',
      description: '觸發紅旗的原因清單（若無則空陣列）',
      items: { type: 'string' },
    },
    disclaimerZh: {
      type: 'string',
      description: '非醫療診斷免責提醒（香港繁體中文）',
    },
  },
  required: [
    'headlineZh',
    'innerVoiceZh',
    'audioObservationZh',
    'visualObservationZh',
    'topCauses',
    'careStepsZh',
    'redFlagTriggered',
    'redFlagReasonsZh',
    'disclaimerZh',
  ],
};

function parseIsoDateUtcMs(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function getHktTodayAndDayAge(nowDate = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Hong_Kong',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const todayHkt = fmt.format(nowDate);
  const birthMs = parseIsoDateUtcMs(CHLOE_BIRTH_DATE);
  const todayMs = parseIsoDateUtcMs(todayHkt);
  const dayAge =
    birthMs !== null && todayMs !== null
      ? Math.max(1, Math.floor((todayMs - birthMs) / 86_400_000) + 1)
      : 1;
  return {
    todayHkt,
    dayAge,
    dayBadge: `D${dayAge}`,
  };
}

export function buildChloeContextSummary(recordsJson, sourceLabel = 'fallback', nowDate = new Date()) {
  const { todayHkt, dayAge, dayBadge } = getHktTodayAndDayAge(nowDate);
  const todayMs = parseIsoDateUtcMs(todayHkt) ?? Date.now();

  const base = {
    source: sourceLabel,
    todayHkt,
    dayAge,
    dayBadge,
    birthDate: CHLOE_BIRTH_DATE,
    netWeightKg: null,
    netWeightDate: null,
    netWeightConditionZh: null,
    milkTargetMl: null,
    dailyLog: null,
    recentVaccineNoteZh: null,
    vaccineWithin72h: false,
    dataUpdatedAt: null,
  };

  if (!recordsJson || typeof recordsJson !== 'object') {
    return base;
  }

  base.dataUpdatedAt = recordsJson.meta?.last_updated ?? null;

  // Strictly use estimated_net_weight_kg (NEVER raw_weight_kg!)
  const measurements = Array.isArray(recordsJson.measurements)
    ? recordsJson.measurements
    : [];
  const validMeasurements = measurements
    .filter(
      (m) =>
        m &&
        !m.exclude_from_trend &&
        typeof m.estimated_net_weight_kg === 'number' &&
        Number.isFinite(m.estimated_net_weight_kg)
    )
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));

  if (validMeasurements.length > 0) {
    const latest = validMeasurements[validMeasurements.length - 1];
    const netKg = Number(latest.estimated_net_weight_kg);
    base.netWeightKg = netKg;
    base.netWeightDate = latest.date ?? null;
    base.netWeightConditionZh = latest.weight_condition_zh ?? null;
    base.milkTargetMl = {
      min: Math.round(netKg * 120),
      max: Math.round(netKg * 150),
    };
  }

  // Strictly check if latest daily_log is actually TODAY in HKT
  const logs = Array.isArray(recordsJson.daily_logs) ? recordsJson.daily_logs : [];
  const sortedLogs = logs
    .filter((l) => l && typeof l.date === 'string')
    .sort((a, b) => a.date.localeCompare(b.date));

  const todayEntry = sortedLogs.find((l) => l.date === todayHkt);
  const picked = todayEntry ?? sortedLogs[sortedLogs.length - 1] ?? null;

  if (picked) {
    const isToday = picked.date === todayHkt;
    const urineOnly =
      typeof picked.urine_only_diapers === 'number' ? picked.urine_only_diapers : null;
    const stoolDiapers =
      typeof picked.stool_diapers === 'number'
        ? picked.stool_diapers
        : typeof picked.stool_count === 'number'
          ? picked.stool_count
          : 0;
    const effectiveWetDiapers =
      urineOnly !== null
        ? urineOnly + stoolDiapers
        : typeof picked.wet_diapers === 'number'
          ? picked.wet_diapers
          : null;

    base.dailyLog = {
      date: picked.date,
      dayAge: picked.day_age ?? null,
      isToday,
      milkMl: typeof picked.milk_ml === 'number' ? picked.milk_ml : null,
      feedsCount: typeof picked.feeds_count === 'number' ? picked.feeds_count : null,
      effectiveWetDiapers,
      stoolCount: typeof picked.stool_count === 'number' ? picked.stool_count : null,
      notes: typeof picked.notes === 'string' ? picked.notes.slice(0, 260) : null,
      statusNoteZh: isToday
        ? '已載入今日紀錄'
        : `今日（${todayHkt}）尚未輸入紀錄，以下僅為最近一日（${picked.date}）參考，切勿當作今日已飲奶量`,
    };
  }

  // Check vaccines within past 72h (completed) or upcoming 24h (scheduled/pending)
  const vaccines = Array.isArray(recordsJson.vaccines) ? recordsJson.vaccines : [];
  const notableVaccines = [];
  for (const v of vaccines) {
    if (!v || typeof v !== 'object') continue;
    const isCompleted = v.status === 'completed' || v.status === 'done';
    const vDateStr = isCompleted
      ? v.completed_date || v.actual_date || v.date
      : v.target_date || v.scheduled_date || v.due_date || v.date;
    const vMs = parseIsoDateUtcMs(vDateStr);
    if (vMs === null) continue;
    const diffDays = Math.round((todayMs - vMs) / 86_400_000);
    const vName = v.name_zh || v.name || v.vaccine_name || '疫苗';
    const vLabel = v.dose ? `${vName}（${v.dose}）` : vName;
    if (isCompleted && diffDays >= 0 && diffDays <= 3) {
      base.vaccineWithin72h = true;
      notableVaccines.push(`${vDateStr} 已接種 ${vLabel}`);
    } else if (!isCompleted && diffDays >= -1 && diffDays <= 0) {
      notableVaccines.push(`${vDateStr} 預計接種 ${vLabel}`);
    }
  }
  if (notableVaccines.length > 0) {
    base.recentVaccineNoteZh = notableVaccines.join('；');
  }

  return base;
}

export function buildSystemInstruction() {
  return [
    '你係女嬰「駱清嵐（Chloe Lok，DOB: 2026-08-26，香港出生）」嘅專屬「兒科數據顧問＋家庭育兒讀心助手」。',
    '所有回覆必須使用自然親切、專業冷靜嘅香港繁體中文及廣東話／港式書面語。',
    '',
    '【硬性安全與醫學規則】',
    '1. 所有分析均不取代註冊兒科醫生之臨床診斷，disclaimerZh 必須明確提醒。',
    '2. 每日奶量基準為 120–150 mL/kg/日，必須以「推算淨重 (estimated_net_weight_kg)」計算，絕不可使用連衣毛重。',
    '3. 若上下文顯示 dailyLog.isToday === false，代表「今日尚未輸入紀錄」，絕不可將舊日奶量或濕片誤當成今日進度。',
    '4. 有效濕尿片公式 = 純小便片 + 大便片（健康下限 ≥ 5–6 片/日）。',
    '5. 嚴禁建議任何禁忌偏方：絕對不可提及或建議「開奶茶」、「七星茶」、「通便藥」、「溝稀奶粉」等做法。',
    '6. 【紅旗熔斷底線】若家長勾選紅旗症狀，或你從音訊／畫面察覺高度異常警號（發燒≥38.0°C、噴射性或黃綠色嘔吐、血便／陶土色便、奶量急跌>30%、濕片<5片/日、異常嗜睡難喚醒、異常尖聲持續哭鬧），必須：',
    '   - redFlagTriggered 設為 true',
    '   - innerVoiceZh 強制設為空字串 ""（嚴禁任何搞笑或賣萌心聲）',
    '   - redFlagReasonsZh 列出具體警號',
    '   - careStepsZh 只提供安全就醫／等待建議與見醫生重點。',
    '7. 如無音訊（audio 未附帶），audioObservationZh 請如實註明「未附帶音訊，是次僅以畫面、微表情時間線與照顧背景綜合分析」。',
    '8. 切勿憑空捏造未見到嘅醫學發現；保持客觀、溫柔、有幫助。',
  ].join('\n');
}

export function buildUserPromptText(payload, chloeContext) {
  const pills = Array.isArray(payload.contextPills)
    ? payload.contextPills
        .map((id) => CONTEXT_PILL_MAP.get(id))
        .filter(Boolean)
        .map((p) => `${p.emoji} ${p.labelZh}`)
    : [];

  const redFlags = Array.isArray(payload.redFlags)
    ? payload.redFlags
        .map((id) => RED_FLAG_MAP.get(id))
        .filter(Boolean)
        .map((r) => r.labelZh)
    : [];

  const hasAudio = Boolean(payload.audio?.data);
  const frameCount = Array.isArray(payload.frames) ? payload.frames.length : 0;

  const lines = [
    `【基本資料】Chloe 駱清嵐｜今日（HKT）：${chloeContext.todayHkt}｜日齡：${chloeContext.dayBadge}（1-indexed）`,
    chloeContext.netWeightKg !== null
      ? `【最新推算淨重】${chloeContext.netWeightKg.toFixed(2)} kg（${chloeContext.netWeightDate ?? '未知日期'}，${chloeContext.netWeightConditionZh ?? '已扣減'}）｜每日目標奶量：${chloeContext.milkTargetMl.min}–${chloeContext.milkTargetMl.max} mL/日`
      : '【最新推算淨重】暫無雲端成長檔連線（請勿自行假設體重）',
  ];

  if (chloeContext.dailyLog) {
    const dl = chloeContext.dailyLog;
    lines.push(
      `【餵養／尿片紀錄（${dl.date}，isToday=${dl.isToday}）】奶量：${dl.milkMl ?? '未記'} mL（${dl.feedsCount ?? '?'} 餐）｜有效濕片：${dl.effectiveWetDiapers ?? '未記'} 片｜大便：${dl.stoolCount ?? '未記'} 次｜註明：${dl.statusNoteZh}`
    );
    if (dl.notes) {
      lines.push(`【紀錄備註】${dl.notes}`);
    }
  } else {
    lines.push('【餵養／尿片紀錄】暫無紀錄');
  }

  if (chloeContext.recentVaccineNoteZh) {
    lines.push(`【疫苗近況】${chloeContext.recentVaccineNoteZh}`);
  }

  lines.push(`【模式】${payload.mode === 'video' ? '相簿舊片片段' : '實時鏡頭採集'}｜畫面截圖：${frameCount} 張｜音訊：${hasAudio ? '已附帶' : '未附帶'}`);
  lines.push(`【家長情境膠囊】${pills.length > 0 ? pills.join('、') : '未選擇'}`);
  lines.push(`【家長紅旗自檢】${redFlags.length > 0 ? `已勾選警號：${redFlags.join('、')}` : '無勾選紅旗警號'}`);

  if (payload.moodTimelineSummary) {
    lines.push(`【本機 40 心情微表情時間線】${String(payload.moodTimelineSummary).slice(0, 600)}`);
  }

  if (payload.userNote) {
    lines.push(`【家長補充】${String(payload.userNote).slice(0, 240)}`);
  }

  lines.push('請根據以上資料與附帶之截圖／音訊，嚴格依照 JSON Schema 回傳分析結果。');
  return lines.join('\n');
}

export function validateAnalyzePayload(body) {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: '請求格式無效' };
  }

  const rawFrames = Array.isArray(body.frames) ? body.frames : [];
  if (rawFrames.length > MAX_FRAMES) {
    return { ok: false, error: `最多只接受 ${MAX_FRAMES} 張關鍵截圖` };
  }

  const frames = [];
  for (const f of rawFrames) {
    if (!f || typeof f !== 'object' || typeof f.data !== 'string') continue;
    const cleanData = f.data.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
    if (!cleanData) continue;
    if (cleanData.length > MAX_FRAME_BASE64_LEN) {
      return { ok: false, error: '截圖檔案過大，請縮小至 512px JPEG' };
    }
    frames.push({
      mime_type: f.mimeType === 'image/png' ? 'image/png' : 'image/jpeg',
      data: cleanData,
    });
  }

  let audio = null;
  if (body.audio && typeof body.audio === 'object' && typeof body.audio.data === 'string') {
    const cleanAudio = body.audio.data.replace(/^data:audio\/[a-zA-Z0-9+.;=-]+;base64,/, '').trim();
    if (cleanAudio) {
      if (cleanAudio.length > MAX_AUDIO_BASE64_LEN) {
        return { ok: false, error: '音訊檔案過大，請保持在 10 秒內壓縮音訊' };
      }
      const allowedMime = String(body.audio.mimeType || 'audio/webm')
        .split(';')[0]
        .trim()
        .toLowerCase();
      audio = {
        mime_type: allowedMime.startsWith('audio/') ? allowedMime : 'audio/webm',
        data: cleanAudio,
      };
    }
  }

  const redFlags = Array.isArray(body.redFlags)
    ? body.redFlags.filter((id) => RED_FLAG_MAP.has(id))
    : [];

  const contextPills = Array.isArray(body.contextPills)
    ? body.contextPills.filter((id) => CONTEXT_PILL_MAP.has(id))
    : [];

  if (frames.length === 0 && !audio && redFlags.length === 0) {
    return { ok: false, error: '至少需要提供截圖、音訊或紅旗自檢項目' };
  }

  return {
    ok: true,
    payload: {
      mode: body.mode === 'video' ? 'video' : 'camera',
      frames,
      audio,
      contextPills,
      redFlags,
      moodTimelineSummary: typeof body.moodTimelineSummary === 'string' ? body.moodTimelineSummary : '',
      userNote: typeof body.userNote === 'string' ? body.userNote : '',
    },
  };
}

export function buildInteractionsInput(payload, chloeContext) {
  const input = [
    {
      type: 'text',
      text: buildUserPromptText(payload, chloeContext),
    },
  ];

  for (const frame of payload.frames) {
    input.push({
      type: 'image',
      mime_type: frame.mime_type,
      data: frame.data,
    });
  }

  if (payload.audio) {
    input.push({
      type: 'audio',
      mime_type: payload.audio.mime_type,
      data: payload.audio.data,
    });
  }

  return input;
}

function stripBannedRemedies(text) {
  if (typeof text !== 'string') return '';
  let cleaned = text;
  for (const term of BANNED_REMEDY_TERMS) {
    if (cleaned.includes(term)) {
      cleaned = cleaned.replaceAll(term, '（已移除不安全偏方）');
    }
  }
  return cleaned;
}

export function sanitizeAnalysisResult(rawParsed, selectedRedFlagIds = [], chloeContext = null) {
  const obj = rawParsed && typeof rawParsed === 'object' ? rawParsed : {};
  const selectedLabels = selectedRedFlagIds
    .map((id) => RED_FLAG_MAP.get(id)?.labelZh)
    .filter(Boolean);

  const aiReasons = Array.isArray(obj.redFlagReasonsZh)
    ? obj.redFlagReasonsZh
        .map((r) => stripBannedRemedies(String(r || '').trim()))
        .filter(Boolean)
    : [];

  const mergedReasons = Array.from(new Set([...selectedLabels, ...aiReasons]));
  const redFlagTriggered =
    selectedLabels.length > 0 || obj.redFlagTriggered === true;

  const rawCauses = Array.isArray(obj.topCauses) ? obj.topCauses.slice(0, 3) : [];
  const topCauses = rawCauses
    .filter((c) => c && typeof c === 'object')
    .map((c) => ({
      labelZh: stripBannedRemedies(String(c.labelZh || '待觀察狀況')),
      probabilityPct: Math.max(0, Math.min(100, Math.round(Number(c.probabilityPct) || 0))),
      rationaleZh: stripBannedRemedies(String(c.rationaleZh || '')),
    }));

  const rawCareSteps = Array.isArray(obj.careStepsZh)
    ? obj.careStepsZh
        .map((s) => stripBannedRemedies(String(s || '').trim()))
        .filter(Boolean)
        .filter((s) => !s.includes('（已移除不安全偏方）'))
    : [];

  if (redFlagTriggered) {
    const safeMedicalSteps =
      rawCareSteps.length >= 2
        ? rawCareSteps.slice(0, 4)
        : [
            '立即記錄症狀開始時間、體溫、最近一次飲奶量與今日有效濕片數。',
            '帶同上述資料盡快聯絡註冊兒科醫生，如伴隨呼吸急促、抽搐或難以喚醒請立即前往急症室。',
            '等待就醫期間保持環境通風安靜，切勿自行餵服成藥或偏方。',
          ];

    return {
      headlineZh: '⚠️ 偵測到兒科紅旗警號，建議盡快求醫',
      innerVoiceZh: '',
      audioObservationZh: stripBannedRemedies(String(obj.audioObservationZh || '已啟用安全熔斷，停止娛樂性解讀。')),
      visualObservationZh: stripBannedRemedies(String(obj.visualObservationZh || '已啟用安全熔斷，停止娛樂性解讀。')),
      topCauses:
        topCauses.length > 0
          ? topCauses
          : [
              {
                labelZh: '需由兒科醫生即時臨床評估',
                probabilityPct: 100,
                rationaleZh: mergedReasons.join('、') || '觸發紅旗安全熔斷條件',
              },
            ],
      careStepsZh: safeMedicalSteps,
      redFlagTriggered: true,
      redFlagReasonsZh: mergedReasons.length > 0 ? mergedReasons : ['AI 偵測到可能需優先評估嘅異常訊號'],
      disclaimerZh: `本工具不取代註冊兒科醫生之臨床診斷；如嵐嵐（${chloeContext?.dayBadge ?? ''}）出現以上警號，請立即求醫或致電急症服務。`,
    };
  }

  return {
    headlineZh: stripBannedRemedies(String(obj.headlineZh || '綜合多模態讀心完成')),
    innerVoiceZh: stripBannedRemedies(String(obj.innerVoiceZh || '唔～爸爸媽媽陪住我就好安心喇！')),
    audioObservationZh: stripBannedRemedies(String(obj.audioObservationZh || '未附帶音訊，僅以畫面與時間線綜合分析。')),
    visualObservationZh: stripBannedRemedies(String(obj.visualObservationZh || '神態整體平穩，可繼續觀察微表情變化。')),
    topCauses:
      topCauses.length > 0
        ? topCauses
        : [
            {
              labelZh: '正常互動／日常需求',
              probabilityPct: 100,
              rationaleZh: '暫無明顯不適跡象，建議結合最近飲奶與換片時間觀察。',
            },
          ],
    careStepsZh:
      rawCareSteps.length > 0
        ? rawCareSteps.slice(0, 4)
        : [
            '留意最近一次飲奶時間與有冇需要掃風。',
            '檢查尿片有冇濕及室溫是否舒適。',
          ],
    redFlagTriggered: false,
    redFlagReasonsZh: [],
    disclaimerZh:
      stripBannedRemedies(String(obj.disclaimerZh || '')) ||
      '以上分析僅供育兒觀察與親子互動參考，並不取代註冊兒科醫生之臨床診斷。',
  };
}

export function buildVertexGenerateContentUrl(model, apiKey, projectId = '', location = 'global') {
  const safeModel = encodeURIComponent(model || DEFAULT_GEMINI_MODEL);
  const safeKey = encodeURIComponent(apiKey || '');
  const proj = String(projectId || '').trim();
  const loc = String(location || 'global').trim() || 'global';
  if (proj) {
    const safeProj = encodeURIComponent(proj);
    const safeLoc = encodeURIComponent(loc);
    const host = loc === 'global' ? 'aiplatform.googleapis.com' : `${safeLoc}-aiplatform.googleapis.com`;
    return `https://${host}/v1/projects/${safeProj}/locations/${safeLoc}/publishers/google/models/${safeModel}:generateContent?key=${safeKey}`;
  }
  return `https://aiplatform.googleapis.com/v1/publishers/google/models/${safeModel}:generateContent?key=${safeKey}`;
}

export function buildVertexGenerateContentBody(payload, chloeContext) {
  const parts = [{ text: buildUserPromptText(payload, chloeContext) }];

  for (const frame of payload.frames) {
    parts.push({
      inlineData: {
        mimeType: frame.mime_type,
        data: frame.data,
      },
    });
  }

  if (payload.audio) {
    parts.push({
      inlineData: {
        mimeType: payload.audio.mime_type,
        data: payload.audio.data,
      },
    });
  }

  return {
    systemInstruction: {
      parts: [{ text: buildSystemInstruction() }],
    },
    contents: [
      {
        role: 'user',
        parts,
      },
    ],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: ANALYZE_RESPONSE_SCHEMA,
    },
  };
}

export function extractTextFromVertexResponse(data) {
  if (!data || typeof data !== 'object') return '';
  const parts = data.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .filter((p) => typeof p?.text === 'string')
    .map((p) => p.text)
    .join('');
}

export function buildWorkersAiMessages(payload, chloeContext, audioTranscript = '') {
  const jsonSpec = [
    '',
    '【輸出格式（非常重要）】',
    '請只輸出單一合法 JSON 物件，不要加任何 markdown 圍欄（```）或額外解釋文字。所有欄位必須完整填寫（香港繁體中文／廣東話）：',
    '{"headlineZh":"10-20字重點標題","innerVoiceZh":"必須用 4 個月大女嬰嵐嵐自己嘅第一人稱口吻（我／嵐嵐）寫港式廣東話心聲；若 redFlagTriggered 為 true 則強制為空字串 \\"\\"","audioObservationZh":"對音訊或靜音狀態的客觀描述","visualObservationZh":"對畫面與微表情時間線的客觀描述","topCauses":[{"labelZh":"原因名稱","probabilityPct":70,"rationaleZh":"簡短理由"},{"labelZh":"次要原因","probabilityPct":30,"rationaleZh":"簡短理由"}],"careStepsZh":["安全實用建議1","安全實用建議2"],"redFlagTriggered":false,"redFlagReasonsZh":[],"disclaimerZh":"非醫療診斷免責提醒"}',
  ].join('\n');

  let userText = buildUserPromptText(payload, chloeContext);
  if (audioTranscript && String(audioTranscript).trim()) {
    userText += `\n【音訊語音辨識（Whisper）】${String(audioTranscript).trim().slice(0, 300)}`;
  }

  const userContent = [{ type: 'text', text: userText }];
  for (const frame of payload.frames) {
    userContent.push({
      type: 'image_url',
      image_url: { url: `data:${frame.mime_type};base64,${frame.data}` },
    });
  }

  return [
    { role: 'system', content: `${buildSystemInstruction()}\n${jsonSpec}` },
    { role: 'user', content: userContent },
  ];
}

export function extractTextFromWorkersAiResponse(result) {
  if (!result) return '';
  const choiceContent = result?.choices?.[0]?.message?.content;
  if (typeof choiceContent === 'string' && choiceContent.trim()) {
    return choiceContent;
  }
  if (typeof result.response === 'string') return result.response;
  if (result.response && typeof result.response === 'object') {
    return JSON.stringify(result.response);
  }
  return '';
}

export function extractJsonFromModelText(rawText) {
  if (typeof rawText !== 'string') return {};
  const trimmed = rawText.trim();
  if (!trimmed) return {};
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(unfenced);
  } catch {
    const first = unfenced.indexOf('{');
    const last = unfenced.lastIndexOf('}');
    if (first >= 0 && last > first) {
      try {
        return JSON.parse(unfenced.slice(first, last + 1));
      } catch {
        return {};
      }
    }
    return {};
  }
}

export function extractTextFromInteractionResponse(data) {
  if (!data || typeof data !== 'object') return '';
  if (typeof data.output_text === 'string' && data.output_text.trim()) {
    return data.output_text;
  }
  if (Array.isArray(data.steps)) {
    const texts = [];
    for (let i = data.steps.length - 1; i >= 0; i -= 1) {
      const step = data.steps[i];
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        const chunk = step.content
          .filter((c) => c?.type === 'text' && typeof c.text === 'string')
          .map((c) => c.text)
          .join('');
        if (chunk) texts.unshift(chunk);
      } else if (texts.length > 0) {
        break;
      }
    }
    if (texts.length > 0) return texts.join('');
  }
  return '';
}

export function verifyFamilyPasscode(provided, expected) {
  const exp = String(expected || '').trim();
  if (!exp) return true;
  const got = String(provided || '').trim();
  if (!got || got.length !== exp.length) return false;
  // Constant-time string comparison (runtime-agnostic)
  let diff = 0;
  for (let i = 0; i < exp.length; i += 1) {
    diff |= exp.charCodeAt(i) ^ got.charCodeAt(i);
  }
  return diff === 0;
}

export class RateLimiter {
  constructor({ maxPerHour = 30, maxPerDay = 100 } = {}) {
    this.maxPerHour = maxPerHour;
    this.maxPerDay = maxPerDay;
    this.buckets = new Map();
  }

  checkAndConsume(key = 'global', nowMs = Date.now()) {
    const hourCutoff = nowMs - 3_600_000;
    const dayCutoff = nowMs - 86_400_000;
    const prev = this.buckets.get(key) || [];
    const withinDay = prev.filter((ts) => ts >= dayCutoff);
    const withinHour = withinDay.filter((ts) => ts >= hourCutoff);

    if (withinHour.length >= this.maxPerHour) {
      this.buckets.set(key, withinDay);
      return {
        allowed: false,
        reason: `每小時 AI 分析上限為 ${this.maxPerHour} 次，請稍後再試`,
        remainingHour: 0,
        remainingDay: Math.max(0, this.maxPerDay - withinDay.length),
      };
    }

    if (withinDay.length >= this.maxPerDay) {
      this.buckets.set(key, withinDay);
      return {
        allowed: false,
        reason: `每日 AI 分析上限為 ${this.maxPerDay} 次，聽日再試啦`,
        remainingHour: Math.max(0, this.maxPerHour - withinHour.length),
        remainingDay: 0,
      };
    }

    withinDay.push(nowMs);
    this.buckets.set(key, withinDay);
    return {
      allowed: true,
      remainingHour: Math.max(0, this.maxPerHour - (withinHour.length + 1)),
      remainingDay: Math.max(0, this.maxPerDay - withinDay.length),
    };
  }

  refundLast(key = 'global') {
    const prev = this.buckets.get(key);
    if (!prev || prev.length === 0) return;
    prev.pop();
    this.buckets.set(key, prev);
  }
}

export function formatGeminiErrorMessage(errOrText, status = 502) {
  const msg = String(errOrText?.message || errOrText || '');
  if (msg.includes('User location is not supported for the API use')) {
    return {
      status: 400,
      code: 'GEO_UNSUPPORTED',
      error:
        '目前請求經過香港節點直連 Gemini Developer API，被 Google 地區政策限制（User location is not supported）。可於 Google Cloud 為專案啟用 Billing 並切換後端設定 GEMINI_BACKEND=vertex 使用官方 Vertex AI 端點。',
    };
  }
  if (msg.includes('requires billing to be enabled')) {
    return {
      status: 403,
      code: 'BILLING_REQUIRED',
      error:
        'Vertex AI 端點需要 Google Cloud 專案啟用 Billing 後方可使用；請於 GCP Console 開通結算再試。',
    };
  }
  if (msg.includes('eligible paid billing account in a supported region')) {
    return {
      status: 403,
      code: 'REGION_OR_TRIAL_BLOCKED',
      error:
        'Google Vertex AI 拒絕此帳單帳戶存取：需於支援地區使用正式付費帳單帳戶（目前免費試用帳戶或香港地區受 Google 服務條款限制）。',
    };
  }
  if (msg.includes('API_KEY_INVALID') || status === 401 || status === 403) {
    return {
      status: 502,
      code: 'API_KEY_REJECTED',
      error: 'Gemini API Key 驗證失敗或無權限，請檢查環境變數設定。',
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 502,
    code: 'UPSTREAM_ERROR',
    error: `AI 分析暫時未能完成：${msg.slice(0, 180)}`,
  };
}
