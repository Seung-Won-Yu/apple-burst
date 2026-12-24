/*
 * 배포용 index.html을 만든다. 나눠 둔 스크립트를 차례대로 index.html 안에 넣는다.
 * 새로 배포한 직후에 브라우저가 기억해 둔 옛 파일과 새 파일이 섞이는 일과, 파일 하나를 못 받아 게임이 멈추는 일을 막는다.
 *
 * 사용법: node tools/bundle.js <내보낼 파일>
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

function bundle(root = path.join(__dirname, '..')) {
    const read = (file) => fs.readFileSync(path.join(root, file));
    const inlined = [];
    const page = read('index.html').toString()
        .replace(/^ *<script defer src="([^"]+)"><\/script>\n/gm, (line, file) => {
            const code = read(file).toString();
            if(/<\/script|<!--/i.test(code)) throw new Error(`${file}: HTML 안에 넣을 수 없는 글자가 있다`);
            inlined.push(`<script>\n${code.trim()}\n</script>\n`);
            return '';
        })
        // 글꼴은 이름이 같아도 내용이 바뀔 수 있어 내용에서 뽑은 표시를 붙인다.
        .replace(/assets\/fonts\/[\w-]+\.woff2/g, (file) => `${file}?v=${crypto.createHash('sha256').update(read(file)).digest('hex').slice(0, 8)}`);
    if(!inlined.length || /<script[^>]+src=/.test(page)) throw new Error('index.html의 스크립트 줄을 읽지 못했다');
    return page.replace('</body>', () => `${inlined.join('')}</body>`);
}

module.exports = { bundle };
if(require.main === module) fs.writeFileSync(process.argv[2], bundle());
