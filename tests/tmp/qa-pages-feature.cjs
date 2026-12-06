const https = require('https');
https.get('https://kysio0780.github.io/Karty1000/', (res) => {
  const chunks = [];
  res.on('data', (c) => chunks.push(c));
  res.on('end', () => {
    const c = Buffer.concat(chunks).toString('utf8');
    for (const t of ['Skopiuj kod odpowiedzi', 'Kod odpowiedzi do skopiowania', 'Przetwórz odpowiedź', 'Chcę dołączyć do salonika', 'Gra przez WiFi']) {
      console.log(JSON.stringify(t), 'in deployed build:', c.includes(t));
    }
  });
}).on('error', (e) => console.log('error:', e.message));
