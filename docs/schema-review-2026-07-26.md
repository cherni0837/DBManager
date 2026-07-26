# 스키마 진단 리포트 (2026-07-26)

읽기 전용 조회(`information_schema` + `COUNT(*)`)만 수행했으며 **실제 변경은 없다.**

재생성: `node scripts/schema-report.mjs` — 연결 정보는 `.env` 를 사용한다.

## 1. 인벤토리

| 인스턴스 | 데이터베이스 | 테이블 | 뷰 | 컬럼 | 데이터 | 인덱스 | 빈 테이블 |
|---|---|--:|--:|--:|--:|--:|--:|
| KOSDAQ | `autocoinx` | 0 | 0 | 0 | 0 B | 0 B | 0 |
| KOSDAQ | `autotradex` | 8 | 0 | 57 | 42.5 GB | 10.6 GB | 2 |
| KOSDAQ | `autotradex_app` | 24 | 1 | 303 | 2.3 GB | 514.8 MB | 5 |
| KOSPI | `autotradex` | 6 | 0 | 42 | 47.3 GB | 14.4 GB | 2 |
| KOSPI | `autotradex_app` | 47 | 1 | 592 | 2.7 GB | 604.4 MB | 10 |

총 **85개** 테이블. 서버 버전 `11.8.3-MariaDB-log`.

## 2. 빈 테이블 (실제 `COUNT(*)` = 0)

`TABLE_ROWS` 는 InnoDB 에서 추정치라, 0 으로 보인 테이블만 실제 `COUNT(*)` 로 재확인한 결과다.
**"비어 있다"가 곧 "지워도 된다"는 뜻은 아니다** — 코멘트를 보고 아직 적재 전인 신규 테이블과 버려진 잔존물을 구분해야 한다.

### KOSDAQ / `autotradex` — 2개

| 테이블 | 생성일 | 코멘트 |
|---|---|---|
| `sample_charts_day` | 2026-04-24 | 일봉 차트 원천 데이터. 연 단위 파티션으로 보관/삭제 용이 BulkInsert 시 사용 |
| `sample_charts_min` | 2026-04-24 | 분봉 차트 원천 데이터(6000종목 대응). PK=(stock_code, trade_at)로 종목/시간 동시 필터 최적화 BulkInsert 시 사용 |

### KOSDAQ / `autotradex_app` — 5개

| 테이블 | 생성일 | 코멘트 |
|---|---|---|
| `corporate_actions_day` | 2026-06-10 | 기업액션 (합병·분할·증자) 정규화 이벤트 · corp_action_adjust 입력 (FEAT-CORPACTION · KOSDAQ 종목) |
| `dart_buyback_decisions` | 2026-05-04 | DART 자기주식취득결정 공시 · Stage 2.3 P1 (S-03 매핑) |
| `decay_monitor_log` | 2026-06-10 | Stage 3.1 베이지안 감쇠 감시 측정 로그 (Market-specific · STAGE3 §3.1 · 권고 read-only) |
| `signals_industry_raw_day` | 2026-04-24 | 업종별 시그널 원시 결과 |
| `signal_correlation_matrix` | 2026-05-01 | Stage 2.2+ 시그널 쌍 잔차 상관 |

### KOSPI / `autotradex` — 2개

| 테이블 | 생성일 | 코멘트 |
|---|---|---|
| `sample_charts_day` | 2026-04-24 | 일봉 차트 원천 데이터. 연 단위 파티션으로 보관/삭제 용이 BulkInsert 시 사용 |
| `sample_charts_min` | 2026-04-24 | 분봉 차트 원천 데이터(6000종목 대응). PK=(stock_code, trade_at)로 종목/시간 동시 필터 최적화 BulkInsert 시 사용 |

### KOSPI / `autotradex_app` — 10개

| 테이블 | 생성일 | 코멘트 |
|---|---|---|
| `corporate_actions_day` | 2026-06-10 | 기업액션 (합병·분할·증자) 정규화 이벤트 · corp_action_adjust 입력 (FEAT-CORPACTION · KOSPI 종목) |
| `decay_monitor_log` | 2026-06-10 | Stage 3.1 베이지안 감쇠 감시 측정 로그 (Market-specific · STAGE3 §3.1 · 권고 read-only) |
| `filter_evaluations` | 2026-05-19 | F4 필터 차단율 측정 (134차 신설) |
| `insider_buy_events` | 2026-05-04 | INSIDER_BUY_SIGNAL feature 입력 (Insider Buy Signal · 내부자 매수 시그널) · 10억+ A/B 본인만 (PII 컬럼 부재 · 44차 신설) |
| `pre_open_signal_delta` | 2026-05-04 | 17:05 base + 06:30 refresh 통합 시그널 델타 (US_SECTOR_SIGNAL · 45차 신설) |
| `runtime_params` | 2026-06-08 | Stage 3 동적 파라미터 스토어 (Global · 정본 DATABASE §5.3 · STAGE3 §4 param_search 챔피언) |
| `signal_affinity_velocity_alerts` | 2026-05-17 | velocity 의심 경보 영속 기록 — FP 측정·임계값 보정 (132차 신설) |
| `us_sector_index_day` | 2026-05-04 | 미국 산업군 ETF·인덱스 일봉 (yfinance · Stooq 무료 소스 · 45차 신설) |
| `weather_alert_daily` | 2026-05-09 | _(없음)_ |
| `withdrawal_log` | 2026-04-24 | 전략 폐기 기록 (Global) |

## 3. KOSPI vs KOSDAQ 스키마 비교

### `autotradex`

- 공통 **4개** / KOSPI 전용 **2개** / KOSDAQ 전용 **4개**
- KOSPI 전용: `kospi_charts_day`, `kospi_charts_min`
- KOSDAQ 전용: `industry_charts_day`, `industry_charts_min`, `kosdaq_charts_day`, `kosdaq_charts_min`

공통 테이블 4개는 **컬럼 정의까지 완전히 일치**한다(스키마 드리프트 없음).

### `autotradex_app`

- 공통 **21개** / KOSPI 전용 **26개** / KOSDAQ 전용 **3개**
- KOSPI 전용: `alerts_log`, `asia_index_day`, `backtest_adoption_runs`, `backtest_runs`, `batch_run_log`, `calibration_history`, `circuit_breaker_events`, `dart_disclosures`, `filter_evaluations`, `indicator_weights`, `insider_buy_events`, `macro_features_day`, `market_regime_day`, `naver_search_trend_week`, `pre_open_signal_delta`, `regime_state_day`, `runtime_params`, `signal_affinity_trials`, `signal_affinity_velocity_alerts`, `signal_stock_affinity`, `signal_stock_affinity_history`, `transfer_population_monthly`, `us_sector_index_day`, `weather_alert_daily`, `webtoon_trending_day`, `withdrawal_log`
- KOSDAQ 전용: `features_industry_day`, `netflix_top10_weekly`, `signals_industry_raw_day`

공통 테이블 21개는 **컬럼 정의까지 완전히 일치**한다(스키마 드리프트 없음).

## 4. 외래 키

전체 85개 테이블 중 FK 선언은 **1건**뿐이다.

| 인스턴스 | DB | 테이블 | 컬럼 | 참조 대상 |
|---|---|---|---|---|
| KOSPI | `autotradex_app` | `backtest_adoption_runs` | `superseded_by` | `backtest_adoption_runs.adoption_id` |

관계는 대부분 자연키(`stock_code`, `trade_date` 등)로만 연결되는 **의도적 설계**로 보인다. 시계열·시세 데이터에서 대용량 삽입 성능 때문에 FK 를 피하는 것은 흔한 선택이므로, FK 추가를 먼저 제안하지 않는다.

## 5. 명명 일관성

### 5.1 날짜/시각 컬럼 접미어

| 접미어 | 서로 다른 컬럼명 수 | 예시 |
|---|--:|---|
| `_at` | 34 | `halted_at`, `deleted_at`, `updated_at`, `trade_at`, `scan_at` … |
| `_date` | 10 | `trade_date`, `ex_date`, `source_event_date`, `week_date`, `event_date` … |
| `_dt` | 5 | `rcept_dt`, `start_dt`, `end_dt`, `effective_dt`, `decided_dt` |
| `_day` | 2 | `signal_day`, `target_day` |

### 5.2 JSON 컬럼 단·복수 혼용

`cell_params_json`, `context_json`, `corp_action_json`, `detail_json`, `evidence_json`, `features_json`, `meta_json`, `param_json`, `params_json`, `raw_json`, `signal_snapshot_json`, `value_json`, `values_json`

### 5.3 기본키 컬럼명

- 단일 컬럼 PK 35개 / 복합 PK 50개
- `<엔티티>_id` 형태: 18개
- 그냥 `id`: 3개 — `netflix_top10_weekly`, `transfer_population_monthly`, `weather_alert_daily`

### 5.4 PK 가 없는 테이블

_없음 — 모든 테이블에 PK 가 있다._

### 5.5 enum 값 표기 혼용

- 전체 enum 컬럼 103개 중 `UPPER_CASE` 92개, `lower_snake` 11개

  - `KOSDAQ/autotradex_app/gainer_catalyst_day.fwd_ret_null_reason`
  - `KOSDAQ/autotradex_app/precision_samples.gap_type`
  - `KOSPI/autotradex_app/backtest_adoption_runs.convention`
  - `KOSPI/autotradex_app/backtest_runs.run_type`
  - `KOSPI/autotradex_app/backtest_runs.track`
  - `KOSPI/autotradex_app/backtest_runs.calibration_method`
  - `KOSPI/autotradex_app/calibration_history.method`
  - `KOSPI/autotradex_app/calibration_history.selection_reason`
  - `KOSPI/autotradex_app/gainer_catalyst_day.fwd_ret_null_reason`
  - `KOSPI/autotradex_app/precision_samples.gap_type`
  - `KOSPI/autotradex_app/withdrawal_log.reason`

## 6. 중복 가능성이 있는 인덱스

한 인덱스의 컬럼 목록이 다른 인덱스의 **앞부분과 완전히 같으면**, 앞선 인덱스는 대개 불필요하다 (복합 인덱스는 왼쪽 접두어만으로도 사용 가능하기 때문). 삭제 전 실제 쿼리 패턴 확인이 필요하다.

| 인스턴스 | DB | 테이블 | 불필요 의심 | 포함하는 인덱스 |
|---|---|---|---|---|
| KOSDAQ | `autotradex_app` | `investor_flow_day` | `idx_date` (trade_at) | `idx_foreign` (trade_at, foreign_net) |
| KOSDAQ | `autotradex_app` | `investor_flow_day` | `idx_date` (trade_at) | `idx_short` (trade_at, short_ratio) |
| KOSDAQ | `autotradex_app` | `netflix_top10_weekly` | `idx_week_category` (week_date, category) | `uq_week_cat_title` (week_date, category, show_title) |
| KOSPI | `autotradex_app` | `investor_flow_day` | `idx_date` (trade_at) | `idx_foreign` (trade_at, foreign_net) |
| KOSPI | `autotradex_app` | `investor_flow_day` | `idx_date` (trade_at) | `idx_short` (trade_at, short_ratio) |
| KOSPI | `autotradex_app` | `naver_search_trend_week` | `idx_keyword` (keyword) | `PRIMARY` (keyword, period_start) |
| KOSPI | `autotradex_app` | `weather_alert_daily` | `idx_date_type` (alert_date, alert_type) | `uk_alert` (alert_date, alert_type, alert_level, stn_id) |

## 7. 문서화(코멘트) 상태

| 인스턴스 | DB | 코멘트 없는 테이블 | 코멘트 없는 컬럼 |
|---|---|--:|--:|
| KOSDAQ | `autotradex` | 1 / 8 | 0 / 57 |
| KOSDAQ | `autotradex_app` | 3 / 24 | 155 / 303 |
| KOSPI | `autotradex` | 1 / 6 | 0 / 42 |
| KOSPI | `autotradex_app` | 6 / 47 | 238 / 592 |
