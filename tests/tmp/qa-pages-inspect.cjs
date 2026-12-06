const https = require('https');
https.get('https://kysio0780.github.io/Karty1000/', (res) => {
  const chunks = [];
  res.on('data', (c) => chunks.push(c));
  res.on('end', () => {
    const c = Buffer.concat(chunks).toString('utf8');
    console.log('status:', res.statusCode, 'bytes:', c.length);
    console.log('script srcs:', JSON.stringify(c.match(/<script[^>]*src="[^"]*"/g) || []));
    console.log('has inline module:', /<script type="module"/.test(c));
    for (const t of ['tysiąc', 'Tysiąc', 'Nowa gra', 'Statystyki', 'WiFi', 'salonik', 'multiplayer', 'WebRTC']) {
      console.log(JSON.stringify(t), c.includes(t));
    }
    const title = c.match(/<title>([^<]*)<\/title>/);
    console.log('title:', title && title[1]);
  });
}).on('error', (e) => console.log('error:', e.message));
