# 2026 병오년 신년 사주·궁합 리포트

생년월일시로 만세력 사주를 계산해 2026년 병오년의 흐름을 풀어 주는 정적 웹앱입니다.
빌드 도구 없이 HTML/CSS/JS만으로 동작하며, GitHub Pages에 그대로 올라갑니다.

- 배포 주소: https://ehdnsj96.github.io/saju-2026/
- 무료로 보이는 범위: 사주 여덟 글자(사주 원국), 오행 분포와 팩트박스, 일간 요약, 2026년 총운·충형파해
- 전체 리포트: 재물·직장·연애·월별 운세·개운 가이드 (3,900원)
- 잠금 화면: 유료 5개 장마다 **내 사주로 실제 계산된 훅 문장**을 먼저 보여 주고, 본문 앞부분만 블러 처리한 뒤 잠금 CTA를 둡니다. 궁합 모드도 두 사람의 충돌 지점을 먼저 노출합니다.

## 쇼츠 (`promo/`)

`promo/topics.json`의 주제를 하나씩 영상으로 만듭니다(1080×1920, 음성 포함).

```bash
python3 promo/make_daily.py                  # 다음 미사용 주제
python3 promo/make_daily.py --index 3        # 특정 주제
python3 promo/make_daily.py --dry-run        # 계획만 출력
python3 promo/make_daily.py --no-state       # 테스트 빌드(state.json 유지)
python3 promo/make_daily.py --out /tmp/test  # 출력 폴더 지정
```

- 첫 장면은 훅 슬라이드(빨간 배지·큰 글씨·천천히 당기는 줌·빠른 음성), 이후 장면은 본문 슬라이드(진행 점·금빛 규칙선)입니다.
- 자막에서 `**단어**`는 금색, `__단어__`는 빨간색으로 강조됩니다.
- 대본에 열람 코드 형식(`SAJU-XXXXXX`)이 들어가면 빌드를 거부합니다.
- 완성 파일은 `promo/out/`에 생기고(깃 제외), 사용 기록은 `promo/state.json`에 남습니다.

## 구성

| 파일 | 역할 |
| --- | --- |
| `index.html` | 화면 구조 |
| `style.css` | 디자인(모바일 퍼스트) |
| `saju.js` | 사주 계산 엔진(오행·십신·세운·월운·강약·궁합) |
| `content.js` | 해설 문장(일간 10종·십신 10종·오행·개운) |
| `app.js` | 화면 렌더링·결제·공유 |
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
  bank: { name: '신한은행', number: '110-436-650893', holder: '김*민' },
  payUrl: '',            // 카카오페이·토스 송금 링크가 있으면 주소 입력
  contactUrl: 'https://open.kakao.com/o/sQfxNc0i', // 입금 확인 창구
  unlockCodeHash: '…',   // SHA-256(열람 코드). 코드 원문은 저장소에 두지 않습니다.
};
```

- 계좌·예금주는 `bank` 값만 바꾸면 사이트에 그대로 반영됩니다.
- 열람 코드를 바꾸려면 새 코드의 SHA-256 값만 `unlockCodeHash`에 넣습니다.
  `python3 -c "import hashlib;print(hashlib.sha256('새코드'.upper().encode()).hexdigest())"`
  코드는 결제를 확인한 구매자에게만 개별로 전달하고, 저장소·문서·메신저 공개 채널에는 남기지 않습니다.
- 입력은 앞뒤 공백을 지우고 대문자로 맞춘 뒤 해시와 비교합니다.
- `contactEmail` 또는 `contactUrl`을 채우면 결제 모달의 「확인 요청」이 그 채널로 연결됩니다.

## 알려진 한계

- 정적 사이트이므로 잠금은 브라우저에서 처리됩니다. 결제 확인 없이 코드를 우회하려는 시도를
  기술적으로 완전히 막지는 못합니다(마이크로 상품 기준의 관용적 수준).
- 음력→양력 변환은 표준 만세력 기준이라, 드물게 한국천문연구원 음력과 하루 차이가 날 수 있습니다.
  정확한 계산이 필요하면 양력 생년월일을 권장합니다.

## 테스트

```bash
pip install quickjs
python3 test/selftest.py       # 엔진 계산 확인(여러 생년월일시)
python3 test/check_content.py  # 해설 데이터 누락 및 app.js 문법 확인
python3 test/render_check.py   # 잠금 카드 훅·블러가 계산값으로 채워지는지 확인
```
