# 2026 병오년 신년 사주·궁합 리포트

생년월일시로 만세력 사주를 계산해 2026년 병오년의 흐름을 풀어 주는 정적 웹앱입니다.
빌드 도구 없이 HTML/CSS/JS만으로 동작하며, GitHub Pages에 그대로 올릴 수 있습니다.

- 배포 주소: https://ehdnsj96.github.io/saju-2026/
- 제작자 미리보기(잠금 해제): `?preview=unlock` — 일반 방문자에게는 안내되지 않습니다.

## 구성

| 파일 | 역할 |
| --- | --- |
| `index.html` | 화면 구조 |
| `style.css` | 디자인(모바일 퍼스트) |
| `saju.js` | 사주 계산 엔진(오행·십신·세운·월운·강약·궁합) |
| `content.js` | 해설 문장(일간 10종·십신 10종·오행·개운) |
| `app.js` | 화면 렌더링·결제·공유·잠금 해제 |
| `vendor/lunar.js` | 만세력 라이브러리 [lunar-javascript](https://github.com/6tail/lunar-javascript) (MIT) |

## 계산 방식

- 연주·월주·일주·시주는 절기(節氣) 기준 만세력으로 계산합니다(1900~2030년).
- 월 경계는 절기(소한·입춘·경칩 …)이며, 연 경계는 입춘입니다.
- 23시 이후 출생은 다음 날 일주로 보는 조자시설을 따릅니다.
- 음력 입력은 표준 음력→양력 변환 후 계산합니다.
- 오행 분포는 천간·지지(지장간 가중치)로 산출하고, 십신·신강약·용신(간이 억부)을 함께 계산합니다.
- 결과는 입력값에 대해 항상 동일합니다(난수 없음).

## 판매 설정 (`app.js` 상단 `PAYMENT_CONFIG`)

```js
var PAYMENT_CONFIG = {
  priceLabel: '3,900원',
  bank: { name: '신한은행', number: '000-000-000000', holder: '김*민' },  // 실제 계좌로 교체
  payUrl: '',            // 카카오페이·토스 송금 링크가 있으면 주소 입력
  contactEmail: '',      // 입금 확인 요청을 받을 이메일
  contactUrl: '',        // 카카오톡 채널·오픈채팅 주소
  unlockCodeHash: '...', // SHA-256(열람 코드). 기본 코드는 2026SAJU (테스트·검수용)
};
```

- 계좌·예금주는 `bank` 값만 바꾸면 사이트에 그대로 반영됩니다.
- 열람 코드를 바꾸려면 새 코드의 SHA-256 값을 `unlockCodeHash`에 넣습니다.
  `python3 -c "import hashlib;print(hashlib.sha256('새코드'.encode()).hexdigest())"`
- `contactEmail` 또는 `contactUrl`을 채우면 결제 모달의 「확인 요청」이 그 채널로 연결됩니다.

## 알려진 한계

- 정적 사이트이므로 잠금은 브라우저에서 처리됩니다. 결제 확인 없이 코드를 우회하려는 시도를
  기술적으로 완전히 막지는 못합니다(마이크로 상품 기준의 관용적 수준).
- 음력→양력 변환은 표준 만세력 기준이라, 드물게 한국천문연구원 음력과 하루 차이가 날 수 있습니다.
  정확한 계산이 필요하면 양력 생년월일을 권장합니다.

## 테스트

```bash
pip install quickjs
python3 test/selftest.py       # 엔진 계산 확인
python3 test/check_content.py  # 해설 데이터 누락 확인
```
