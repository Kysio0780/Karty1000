const https = require('https');
https.get('https://kysio0780.github.io/Karty1000/', (res) => {
  const chunks = [];
  res.on('data', (c) => chunks.push(c));
  res.on('end', () => {
    const c = Buffer.concat(chunks).toString('utf8');
    console.log('status:', res.statusCode);
    console.log('mojibake "TwArj":', c.includes('Tw\u0102\u0142j'));
    console.log('correct "Twoj" with o-acute:', c.includes('Tw\u00f3j'));
    const m = c.match(/Tw\u0102\u0142j/g);
    console.log('mojibake count:', m ? m.length : 0);
  });
}).on('error', (e) => console.log('error:', e.message));
