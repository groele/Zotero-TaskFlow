// Smart natural-language quick-add parser for TaskFlow

const QuickParser = {
  parse(rawText, fallbackPriority = null) {
    let text = String(rawText || '').trim();
    if (!text) return { title: '', priority: fallbackPriority, dueDate: null, academicType: null, category: '', tags: [], tokens: [] };

    let priority = fallbackPriority;
    let dueDate = null;
    let academicType = null;
    let category = '';
    const tags = [];
    const tokens = [];

    const prioRules = [
      { re: /(?:^|\s)!(?:高|high|p1)(?=\s|$)/gi, val: 'high', label: '高优先级' },
      { re: /(?:^|\s)!(?:中|med|medium|p2)(?=\s|$)/gi, val: 'medium', label: '中优先级' },
      { re: /(?:^|\s)!(?:低|low|p3)(?=\s|$)/gi, val: 'low', label: '低优先级' }
    ];
    for (const rule of prioRules) {
      if (rule.re.test(text)) {
        priority = rule.val;
        tokens.push({ kind: 'priority', label: rule.label });
        text = text.replace(rule.re, ' ');
      }
    }

    const typeRules = [
      { re: /(?:^|\s)~(?:研读|阅读|read)(?=\s|$)/gi, val: 'literature_reading', cat: '论文研读', label: '论文研读' },
      { re: /(?:^|\s)~(?:写作|撰写|write)(?=\s|$)/gi, val: 'writing', cat: '论文写作', label: '论文写作' },
      { re: /(?:^|\s)~(?:实验|代码|exp)(?=\s|$)/gi, val: 'experiment', cat: '代码实验', label: '实验复现' },
      { re: /(?:^|\s)~(?:投稿|截稿|ddl)(?=\s|$)/gi, val: 'submission', cat: '会议投稿', label: '截稿 DDL' },
      { re: /(?:^|\s)~(?:审稿|评阅|review)(?=\s|$)/gi, val: 'peer_review', cat: '审稿评阅', label: '同行审稿' }
    ];
    for (const rule of typeRules) {
      if (rule.re.test(text)) {
        academicType = rule.val;
        category = rule.cat;
        tokens.push({ kind: 'type', label: rule.label });
        text = text.replace(rule.re, ' ');
      }
    }

    const formatOffset = (days) => {
      const d = new Date();
      d.setDate(d.getDate() + days);
      return typeof Utils !== 'undefined' ? Utils.toDateISO(d) : d.toISOString().slice(0, 10);
    };

    const dateMatch = text.match(/(?:^|\s)@(\d{4}-\d{2}-\d{2}|今天|today|明天|tomorrow|后天|(\d+)天后|下?周([一二三四五六日天]))(?=\s|$)/i);
    if (dateMatch) {
      const token = dateMatch[1];
      const lower = token.toLowerCase();
      if (lower === '今天' || lower === 'today') {
        dueDate = formatOffset(0);
        tokens.push({ kind: 'date', label: '今天' });
      } else if (lower === '明天' || lower === 'tomorrow') {
        dueDate = formatOffset(1);
        tokens.push({ kind: 'date', label: '明天' });
      } else if (lower === '后天') {
        dueDate = formatOffset(2);
        tokens.push({ kind: 'date', label: '后天' });
      } else if (dateMatch[2]) {
        const offset = Math.min(365, Math.max(1, parseInt(dateMatch[2], 10)));
        dueDate = formatOffset(offset);
        tokens.push({ kind: 'date', label: `${offset}天后` });
      } else if (dateMatch[3]) {
        const map = { '日': 0, '天': 0, '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6 };
        const targetDay = map[dateMatch[3]];
        const now = new Date();
        let diff = (targetDay - now.getDay() + 7) % 7;
        if (diff === 0 || token.startsWith('下')) diff = diff === 0 ? 7 : diff + (token.startsWith('下') && diff < 7 ? 0 : 0);
        if (token.startsWith('下')) {
          const curDay = now.getDay() || 7;
          const tDay = targetDay === 0 ? 7 : targetDay;
          diff = (7 - curDay) + tDay;
        }
        dueDate = formatOffset(diff);
        tokens.push({ kind: 'date', label: dueDate });
      } else if (/^\d{4}-\d{2}-\d{2}$/.test(token)) {
        dueDate = token;
        tokens.push({ kind: 'date', label: token });
      }
      text = text.replace(dateMatch[0], ' ');
    }

    const tagMatches = [...text.matchAll(/(?:^|\s)#([^\s#@!~]+)/g)];
    for (const m of tagMatches) {
      const tag = m[1].trim();
      if (tag && !tags.includes(tag)) {
        tags.push(tag);
        tokens.push({ kind: 'tag', label: `#${tag}` });
      }
      text = text.replace(m[0], ' ');
    }

    const cleanTitle = text.replace(/\s+/g, ' ').trim();
    return {
      title: cleanTitle || String(rawText || '').trim(),
      priority,
      dueDate,
      academicType,
      category,
      tags,
      tokens
    };
  }
};

if (typeof window !== 'undefined') {
  window.QuickParser = QuickParser;
}
