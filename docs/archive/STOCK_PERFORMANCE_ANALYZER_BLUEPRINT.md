# Stock Performance Analyzer And Prediction System Blueprint

> Archived 2026-12-18. The original June 2026 spec for the standalone Stock Performance Analyzer, which now lives in `execution_dashboard/`. Kept as design rationale; the code and `PRODUCT.md` are the current source of truth.

Last updated: 2026-06-20

This document lays out a detailed plan for building a program that analyzes stock performance using only numerical market data, trading data, and optionally numeric fundamentals. It intentionally avoids news, social sentiment, analyst commentary, text embeddings, rumors, and subjective labels.

Important: this is a software and quantitative research blueprint, not financial advice. Stock prediction is noisy, unstable, and easy to overfit. The program should communicate probabilities, uncertainty, risk, and historical evidence instead of presenting predictions as guarantees.

---

## 1. Core Goal

Build a program that can:

1. Pull clean historical stock data.
2. Store it in a repeatable local database.
3. Calculate performance metrics from prices and volume.
4. Build numerical features from historical trading data.
5. Train predictive models without lookahead bias.
6. Backtest predictions with realistic transaction costs and slippage.
7. Produce ranked stock reports, risk summaries, and forecast intervals.
8. Track model quality over time so weak models are detected early.
9. Convert predictions into trade setup suggestions with entry, exit, stop, risk, and position size.
10. Optionally run those setups through a paper-trading or broker-execution bot with strict safety gates.

The ideal output is not "buy this stock because the model says so." The ideal output is:

```text
Ticker: MSFT
As of: 2026-05-26 close
Horizon: 20 trading days
Expected return: 2.1%
Prediction interval: -5.4% to 8.7%
Probability positive: 58%
Risk score: Medium
Model confidence: Moderate
Historical similar-signal win rate: 55%
Backtested net Sharpe: 0.84
Max drawdown in strategy test: -18.2%
```

---

## 2. Scope Rules

### 2.1 Allowed Data

Use numerical and structured data only:

| Data Type | Examples | Use |
|---|---|---|
| OHLCV bars | Open, high, low, close, adjusted close, volume | Core price and trend analysis |
| Intraday bars | 1 minute, 5 minute, 15 minute bars | Short-horizon features and liquidity analysis |
| Trades | Price, size, exchange, timestamp | Microstructure features if available |
| Quotes | Bid, ask, spread, depth if available | Liquidity and slippage modeling |
| Corporate actions | Splits, dividends | Adjust prices and returns correctly |
| Index data | SPY, QQQ, sector ETFs, VIX | Benchmark and regime features |
| Numeric fundamentals | Revenue, EPS, debt, cash flow, margins | Optional, numeric-only analysis |
| Calendar data | Trading sessions, holidays, earnings dates if numeric/event coded | Avoid missing bars and encode events |
| Risk-free rate | Treasury yield or similar | Sharpe, excess returns, CAPM-style metrics |

### 2.2 Disallowed Data

To keep the program "pure based on numbers and trading data," exclude:

| Disallowed Source | Why |
|---|---|
| News articles | Textual and subjective |
| Social media | Noisy and text-driven |
| Analyst ratings | Opinion-based |
| Insider commentary | Non-price narrative |
| Manually labeled "good" or "bad" stocks | Introduces subjective bias |
| Future revised data in historical training | Causes leakage |
| Any feature not available at prediction time | Causes lookahead bias |

### 2.3 Optional Numeric Fundamentals Mode

There are two valid modes:

1. Strict trading-data-only mode:
   - Uses OHLCV, trades, quotes, corporate actions, benchmarks, and market calendar.
   - Best if you want a pure technical/quant system.

2. Numeric fundamentals mode:
   - Adds financial statement numbers from sources like SEC EDGAR XBRL.
   - Still excludes text and narrative.
   - Requires careful filing-date handling so the model only sees numbers after they became public.

---

## 3. Recommended Tech Stack

### 3.1 Best Starting Stack

| Layer | Recommended Tool | Why |
|---|---|---|
| Language | Python 3.11+ | Strong data science ecosystem |
| DataFrames | pandas or Polars | Time series manipulation |
| Storage | DuckDB plus Parquet | Simple, fast, local analytical storage |
| API validation | Pydantic | Clean data contracts |
| Modeling | scikit-learn | Strong baselines and validation tools |
| Gradient boosting | LightGBM or XGBoost | Often strong on tabular data |
| Deep learning | PyTorch | Optional for sequence models |
| Backtesting | vectorbt, backtrader, or custom engine | Depends on realism needs |
| Visualization | Plotly, matplotlib, or Altair | Reports and charts |
| Dashboard | Streamlit, FastAPI plus React, or Dash | Interactive exploration |
| Scheduling | cron, Task Scheduler, Prefect, or Airflow | Regular data refresh |
| Testing | pytest | Unit and integration tests |
| Experiment tracking | MLflow or local JSON registry | Compare model runs |

### 3.2 Minimal First Version

If you want to start lean:

```text
Python
pandas
numpy
scikit-learn
DuckDB
Parquet
Plotly
pytest
```

Only add complex tools after the simple pipeline works.

---

## 4. High-Level Architecture

```text
                             +---------------------+
                             |  Data Providers     |
                             |  OHLCV, trades, SEC |
                             +----------+----------+
                                        |
                                        v
                             +---------------------+
                             |  Ingestion Layer    |
                             |  fetch, normalize   |
                             +----------+----------+
                                        |
                                        v
                             +---------------------+
                             |  Raw Data Store     |
                             |  immutable copies   |
                             +----------+----------+
                                        |
                                        v
                             +---------------------+
                             |  Clean Data Store   |
                             |  adjusted, checked  |
                             +----------+----------+
                                        |
                                        v
                             +---------------------+
                             |  Feature Pipeline   |
                             |  lagged indicators  |
                             +----------+----------+
                                        |
                                        v
                             +---------------------+
                             |  Model Training     |
                             |  walk-forward CV    |
                             +----------+----------+
                                        |
                                        v
       +---------------------+---------------------+---------------------+
       |                                           |                     |
       v                                           v                     v
+--------------+                            +--------------+     +--------------+
| Predictions  |                            | Backtesting  |     | Reports/API  |
| probabilities|                            | net results  |     | dashboard    |
+--------------+                            +--------------+     +--------------+
```

### 4.1 Main Components

| Component | Responsibility |
|---|---|
| `data_ingestion` | Fetch data from providers, validate schema, save raw snapshots |
| `data_quality` | Detect missing bars, duplicate rows, bad prices, split errors |
| `storage` | Read/write Parquet and query DuckDB |
| `features` | Create lagged numerical features |
| `targets` | Create future return, direction, volatility, and drawdown labels |
| `models` | Train, validate, save, and load prediction models |
| `backtest` | Simulate strategies from model predictions |
| `reports` | Build scorecards, charts, ranking tables, and diagnostics |
| `api` | Serve predictions and analysis to other apps |
| `cli` | Run data refresh, training, prediction, and reports from terminal |

---

## 5. Suggested Project Layout

```text
stock-performance-analyzer/
  README.md
  pyproject.toml
  .env.example
  .gitignore

  config/
    default.yaml
    data_sources.yaml
    model_profiles.yaml
    backtest_profiles.yaml

  data/
    raw/
      provider_name/
        prices/
        corporate_actions/
        fundamentals/
    interim/
    processed/
      prices.parquet
      features.parquet
      targets.parquet
    predictions/
    model_registry/
    reports/

  notebooks/
    01_data_exploration.ipynb
    02_feature_exploration.ipynb
    03_model_diagnostics.ipynb
    04_backtest_review.ipynb

  src/
    stock_analyzer/
      __init__.py
      cli.py
      config.py
      logging_config.py

      data/
        providers/
          base.py
          polygon_provider.py
          nasdaq_data_link_provider.py
          sec_edgar_provider.py
          csv_provider.py
        ingestion.py
        calendar.py
        corporate_actions.py
        quality.py
        storage.py
        schemas.py

      analytics/
        returns.py
        risk.py
        performance.py
        liquidity.py
        benchmark.py
        regimes.py

      features/
        technical.py
        volume.py
        volatility.py
        relative_strength.py
        fundamentals.py
        feature_store.py
        feature_sets.py

      targets/
        future_returns.py
        classification.py
        ranking.py
        volatility_targets.py

      models/
        baselines.py
        sklearn_models.py
        boosting.py
        sequence_models.py
        calibration.py
        registry.py
        train.py
        predict.py
        evaluate.py

      backtest/
        engine.py
        portfolio.py
        costs.py
        sizing.py
        signals.py
        metrics.py
        walk_forward.py

      trading/
        setups.py
        risk_gate.py
        order_builder.py
        paper_broker.py
        broker_base.py
        execution_loop.py
        journal.py

      reports/
        charts.py
        scorecards.py
        html_report.py
        markdown_report.py

      dashboard/
        app.py
        layout.py
        widgets.py
        state.py

      api/
        main.py
        routes.py
        response_models.py

  tests/
    test_returns.py
    test_features_no_leakage.py
    test_targets.py
    test_backtest_costs.py
    test_data_quality.py
```

---

## 6. Data Source Strategy

### 6.1 Provider Selection Criteria

Choose providers based on:

1. Historical coverage.
2. Adjusted and unadjusted prices.
3. Split and dividend data.
4. Intraday availability.
5. API reliability.
6. Rate limits.
7. License terms.
8. Survivorship-bias controls.
9. Cost.
10. Whether timestamps and exchange calendars are documented.

### 6.2 Possible Sources

| Source | Best For | Notes |
|---|---|---|
| Polygon.io | Stocks, aggregates, trades, quotes depending on plan | Paid plans may be needed for deeper history and real-time data |
| Nasdaq Data Link | Market and alternative datasets | Dataset availability and licensing vary |
| SEC EDGAR APIs | Numeric company filings and XBRL facts | Good for optional fundamentals mode |
| Stooq or CSV downloads | Quick prototypes | Validate quality before trusting |
| Broker APIs | Account-linked trading and possibly market data | Use carefully; broker data permissions vary |

### 6.3 Raw Data Principle

Always save raw provider responses before cleaning them.

Why:

1. You can reproduce past calculations.
2. Provider corrections can be audited.
3. Bugs in the cleaner can be fixed without refetching everything.
4. Model versions can point to exact data versions.

Suggested raw path:

```text
data/raw/{provider}/{dataset}/{symbol}/{request_date}/{response_file}.json
```

Example:

```text
data/raw/polygon/aggs/AAPL/2026-05-27/2020-01-01_2026-05-26.json
```

### 6.4 Data Contracts

Create strict schemas for every normalized dataset.

#### Daily Price Schema

| Column | Type | Meaning |
|---|---|---|
| `symbol` | string | Stock ticker |
| `date` | date | Trading date |
| `open` | float | Raw open price |
| `high` | float | Raw high price |
| `low` | float | Raw low price |
| `close` | float | Raw close price |
| `volume` | integer | Share volume |
| `vwap` | float optional | Volume-weighted average price |
| `transactions` | integer optional | Number of trades |
| `adjusted_close` | float optional | Split/dividend adjusted close |
| `split_factor` | float | Split adjustment factor |
| `dividend` | float | Cash dividend |
| `source` | string | Data provider |
| `ingested_at` | datetime | Load timestamp |

#### Intraday Bar Schema

| Column | Type | Meaning |
|---|---|---|
| `symbol` | string | Stock ticker |
| `timestamp_utc` | datetime | Bar timestamp in UTC |
| `session_date` | date | Local market session date |
| `timeframe` | string | Example: `1m`, `5m`, `15m` |
| `open` | float | Bar open |
| `high` | float | Bar high |
| `low` | float | Bar low |
| `close` | float | Bar close |
| `volume` | integer | Bar volume |
| `vwap` | float optional | VWAP |
| `source` | string | Provider |

#### Corporate Actions Schema

| Column | Type | Meaning |
|---|---|---|
| `symbol` | string | Ticker |
| `ex_date` | date | Effective date |
| `action_type` | string | `split`, `dividend`, `merger`, etc. |
| `split_from` | float optional | Split old shares |
| `split_to` | float optional | Split new shares |
| `cash_amount` | float optional | Dividend amount |
| `currency` | string optional | Currency |
| `source` | string | Provider |

#### Prediction Output Schema

| Column | Type | Meaning |
|---|---|---|
| `symbol` | string | Stock ticker |
| `as_of_date` | date | Date features were known |
| `horizon_days` | integer | Forecast horizon |
| `target_type` | string | `return`, `direction`, `rank`, `volatility` |
| `expected_return` | float optional | Predicted future return |
| `probability_up` | float optional | Probability future return is positive |
| `predicted_volatility` | float optional | Forecast volatility |
| `lower_interval` | float optional | Lower prediction interval |
| `upper_interval` | float optional | Upper prediction interval |
| `confidence_score` | float optional | Model confidence score |
| `model_id` | string | Model version |
| `feature_set_id` | string | Feature version |
| `created_at` | datetime | Prediction creation time |

---

## 7. Data Quality Checks

The data quality layer is one of the most important parts of the system. Bad stock data can make a useless model look smart.

### 7.1 Price Integrity Checks

For each OHLCV row:

1. `high >= max(open, close, low)`
2. `low <= min(open, close, high)`
3. `open > 0`
4. `high > 0`
5. `low > 0`
6. `close > 0`
7. `volume >= 0`
8. No duplicate `symbol + date` rows.
9. Missing trading days are explained by the market calendar.
10. Huge one-day moves are checked against splits, dividends, or halts.

### 7.2 Adjustment Checks

You need both raw and adjusted prices.

Use raw prices for:

1. Trade simulation.
2. Slippage.
3. Order sizing.
4. Realistic execution.

Use adjusted prices for:

1. Historical return calculation.
2. Long-term charts.
3. Feature consistency across splits.

Check:

```text
adjusted_return_t = adjusted_close_t / adjusted_close_t-1 - 1
raw_return_t = close_t / close_t-1 - 1
```

If raw return is extreme but adjusted return is normal, a split or dividend likely explains it.

### 7.3 Missing Data Rules

Classify missing data:

| Missing Type | Example | Handling |
|---|---|---|
| Market holiday | No stocks trade | Expected |
| Ticker-specific halt | One ticker has no bars | Flag |
| IPO start | No history before listing | Expected |
| Delisting end | No future bars | Must avoid survivorship bias |
| Provider outage | Many symbols missing | Re-fetch or mark bad |
| Sparse volume | Illiquid ticker | Keep but classify liquidity risk |

### 7.4 Survivorship Bias

Do not only train on stocks that exist today. That makes history look cleaner than it was.

Mitigations:

1. Store ticker listing and delisting dates if available.
2. Build historical universes by date.
3. Include delisted symbols when possible.
4. Avoid using today's S&P 500 membership for old training periods.
5. When unavailable, clearly label the limitation in reports.

---

## 8. Core Calculations

### 8.1 Returns

Use multiple return definitions.

#### Simple Return

```text
simple_return_t = close_t / close_t-1 - 1
```

#### Log Return

```text
log_return_t = ln(close_t / close_t-1)
```

Use log returns for many statistical calculations because they add cleanly over time.

### 8.2 Cumulative Return

```text
cumulative_return = product(1 + daily_return) - 1
```

### 8.3 Annualized Return

For daily data:

```text
annualized_return = (1 + cumulative_return) ^ (252 / trading_days) - 1
```

### 8.4 Volatility

```text
annualized_volatility = std(daily_returns) * sqrt(252)
```

### 8.5 Sharpe Ratio

```text
sharpe = mean(daily_return - daily_risk_free_rate) / std(daily_return) * sqrt(252)
```

### 8.6 Sortino Ratio

```text
sortino = mean(excess_return) / std(negative_excess_returns) * sqrt(252)
```

### 8.7 Maximum Drawdown

```text
wealth_index_t = cumulative_product(1 + return_t)
running_peak_t = max(wealth_index_0 through wealth_index_t)
drawdown_t = wealth_index_t / running_peak_t - 1
max_drawdown = min(drawdown_t)
```

### 8.8 Beta To Benchmark

```text
beta = covariance(stock_returns, benchmark_returns) / variance(benchmark_returns)
```

### 8.9 Alpha

```text
alpha = stock_return - (risk_free_rate + beta * (benchmark_return - risk_free_rate))
```

### 8.10 Value At Risk

Historical 95 percent daily VaR:

```text
var_95 = percentile(daily_returns, 5)
```

Expected shortfall:

```text
expected_shortfall_95 = mean(returns where returns <= var_95)
```

### 8.11 Liquidity Metrics

| Metric | Formula / Definition |
|---|---|
| Dollar volume | `close * volume` |
| Turnover | `volume / shares_outstanding` if available |
| Amihud illiquidity | `abs(return) / dollar_volume` |
| Bid-ask spread | `(ask - bid) / midpoint` |
| Volume z-score | `(volume - rolling_mean_volume) / rolling_std_volume` |

---

## 9. Feature Engineering

All features must be calculated using only data available at or before `as_of_date`.

### 9.1 Feature Naming Convention

Use names that encode:

1. Source.
2. Calculation.
3. Lookback window.
4. Lag.

Examples:

```text
ret_1d_lag1
ret_5d_lag1
volatility_20d_lag1
rsi_14d_lag1
volume_z_60d_lag1
relative_strength_spy_20d_lag1
drawdown_from_252d_high_lag1
```

The `lag1` suffix reminds you the feature was shifted so it does not use future information.

### 9.2 Return Features

| Feature | Meaning |
|---|---|
| `ret_1d` | Last daily return |
| `ret_5d` | 5-day return |
| `ret_20d` | 20-day return |
| `ret_60d` | 60-day return |
| `ret_252d` | 1-year return |
| `log_ret_1d` | Daily log return |
| `rolling_return_rank_20d` | Rank of 20-day return in recent history |

### 9.3 Trend Features

| Feature | Meaning |
|---|---|
| `sma_10_ratio` | Close divided by 10-day moving average |
| `sma_50_ratio` | Close divided by 50-day moving average |
| `sma_200_ratio` | Close divided by 200-day moving average |
| `ema_12_26_diff` | Fast EMA minus slow EMA |
| `macd` | MACD line |
| `macd_signal_diff` | MACD minus signal line |
| `price_position_52w` | Close position between 52-week low and high |

### 9.4 Volatility Features

| Feature | Meaning |
|---|---|
| `volatility_5d` | Rolling 5-day standard deviation of returns |
| `volatility_20d` | Rolling 20-day standard deviation |
| `volatility_60d` | Rolling 60-day standard deviation |
| `atr_14d` | Average true range |
| `parkinson_volatility_20d` | High-low volatility estimator |
| `gap_volatility_20d` | Volatility of open-to-previous-close gaps |

### 9.5 Volume And Liquidity Features

| Feature | Meaning |
|---|---|
| `volume_z_20d` | Volume z-score |
| `dollar_volume_20d_avg` | Average dollar volume |
| `volume_trend_20d_60d` | 20-day average volume divided by 60-day average volume |
| `price_volume_corr_20d` | Rolling correlation between return and volume |
| `amihud_20d` | Illiquidity estimate |

### 9.6 Relative Strength Features

Compare stock performance to benchmarks:

| Feature | Meaning |
|---|---|
| `ret_minus_spy_20d` | Stock 20-day return minus SPY 20-day return |
| `ret_minus_sector_20d` | Stock return minus sector ETF return |
| `beta_60d` | Rolling beta to benchmark |
| `correlation_spy_60d` | Rolling correlation to benchmark |
| `residual_return_20d` | Return unexplained by benchmark |

### 9.7 Regime Features

Market behavior changes. Add numeric regime indicators:

| Feature | Meaning |
|---|---|
| `spy_above_sma_200` | 1 if benchmark is above 200-day SMA |
| `vix_percentile_252d` | VIX percentile in last year |
| `market_volatility_20d` | Benchmark volatility |
| `sector_momentum_rank` | Sector momentum rank |
| `correlation_regime` | Average cross-stock correlation |

### 9.8 Calendar Features

Use numeric calendar features, not narratives:

| Feature | Meaning |
|---|---|
| `day_of_week` | 0 to 4 |
| `month` | 1 to 12 |
| `month_end_flag` | 1 near month end |
| `quarter_end_flag` | 1 near quarter end |
| `days_since_earnings` | Optional if event dates are available |
| `days_until_earnings` | Optional, only if known at the time |

### 9.9 Numeric Fundamental Features

Only in optional fundamentals mode:

| Feature | Meaning |
|---|---|
| `revenue_growth_yoy` | Year-over-year revenue growth |
| `gross_margin` | Gross profit / revenue |
| `operating_margin` | Operating income / revenue |
| `net_margin` | Net income / revenue |
| `debt_to_equity` | Debt / equity |
| `free_cash_flow_margin` | Free cash flow / revenue |
| `earnings_yield` | EPS / price |
| `book_to_market` | Book value / market cap |

Critical rule: align fundamentals by filing date, not fiscal period end date. If a quarter ended on March 31 but was filed on May 5, the model cannot use it before May 5.

---

## 10. Target Design For Prediction

The model target defines what "prediction" means.

### 10.1 Future Return Target

For horizon `h`:

```text
future_return_h = adjusted_close_t+h / adjusted_close_t - 1
```

Examples:

| Target | Meaning |
|---|---|
| `future_return_1d` | Next trading day return |
| `future_return_5d` | Next week return |
| `future_return_20d` | Approx next month return |
| `future_return_60d` | Approx next quarter return |

### 10.2 Direction Target

```text
direction_h = 1 if future_return_h > 0 else 0
```

This is useful for classification models, but the class boundary at zero can be noisy.

Better variants:

```text
direction_h = 1 if future_return_h > transaction_cost_threshold else 0
```

or:

```text
strong_up_h = 1 if future_return_h > percentile_60 else 0
strong_down_h = 1 if future_return_h < percentile_40 else 0
```

### 10.3 Cross-Sectional Rank Target

Instead of predicting exact return, predict which stocks will outperform peers.

```text
rank_target_h = percentile_rank(future_return_h among universe on same date)
```

This often works better for stock selection because it removes broad market direction from the problem.

### 10.4 Volatility Target

Predict future realized volatility:

```text
future_volatility_h = std(daily_returns from t+1 through t+h) * sqrt(252)
```

This helps position sizing and risk control.

### 10.5 Drawdown Target

Predict worst decline over the next horizon:

```text
future_max_drawdown_h = min(cumulative_return_path from t+1 through t+h)
```

This is useful for risk-aware ranking.

---

## 11. Modeling Strategy

### 11.1 Start With Baselines

Never start with a complex model. First build baselines.

| Baseline | Prediction |
|---|---|
| Zero return | Expected return is 0 |
| Historical mean | Average past return |
| Momentum baseline | Recent winners continue |
| Mean reversion baseline | Recent losers bounce |
| Benchmark beta baseline | Stock follows market beta |
| Random rank | Sanity check |

If a machine learning model cannot beat these after costs, it is not useful.

### 11.2 Recommended Model Ladder

Build in this order:

1. Baseline models.
2. Linear regression or ridge regression.
3. Logistic regression for direction.
4. Random forest.
5. Gradient boosting.
6. Quantile regression or conformal intervals.
7. Ensemble of different models.
8. Optional sequence model if enough data exists.

### 11.3 Regression Models

Use for:

1. Expected future return.
2. Future volatility.
3. Future drawdown.

Candidate models:

| Model | Strength | Weakness |
|---|---|---|
| Ridge regression | Stable, interpretable | May underfit nonlinear patterns |
| Elastic Net | Feature selection | Still mostly linear |
| Random forest regressor | Nonlinear, robust | Can overfit, less smooth |
| Gradient boosting regressor | Strong tabular performance | Needs careful validation |
| Quantile regressor | Prediction intervals | More setup |

### 11.4 Classification Models

Use for:

1. Probability of positive return.
2. Probability of outperforming benchmark.
3. Probability of large drawdown.

Candidate models:

| Model | Strength | Weakness |
|---|---|---|
| Logistic regression | Interpretable probability baseline | Linear boundary |
| Random forest classifier | Nonlinear | Calibration can be weak |
| Gradient boosting classifier | Strong on tabular data | Can overfit |
| Calibrated classifier | Better probabilities | Extra validation needed |

### 11.5 Ranking Models

Use for:

1. Selecting top stocks each rebalance date.
2. Long-short strategies.
3. Portfolio construction.

Approaches:

1. Predict future returns, then rank.
2. Predict percentile rank directly.
3. Use learning-to-rank methods if you have enough data.
4. Use information coefficient as a main metric.

### 11.6 Sequence Models

Only add after tabular baselines work.

Possible models:

1. LSTM.
2. GRU.
3. Temporal convolutional network.
4. Transformer encoder.

Warnings:

1. They need lots of data.
2. They overfit easily.
3. They are harder to debug.
4. They still need walk-forward validation.
5. They do not magically solve market noise.

---

## 12. Leakage Prevention

This section is non-negotiable. Most impressive-looking stock prediction systems fail here.

### 12.1 Common Leakage Mistakes

| Mistake | Why It Is Bad |
|---|---|
| Using same-day close to predict same-day close | Future information |
| Fitting scalers on full dataset | Future distribution leaks into training |
| Random train/test split | Future dates leak into train/test structure |
| Using final index membership historically | Survivorship bias |
| Using revised fundamentals before filing date | Point-in-time leak |
| Tuning hyperparameters on final test set | Test contamination |
| Ignoring split/dividend timing | False historical signals |
| Forward filling data across unavailable periods | May fabricate information |

### 12.2 Safe Feature Timing

If predicting after market close for the next day:

```text
features as of date t may use close_t
target is return from close_t to close_t+h
prediction timestamp is after close_t is known
```

If predicting before market open:

```text
features as of date t may only use data through close_t-1
target is return from open_t or close_t onward
```

Be explicit. Store the prediction timestamp.

### 12.3 Time-Aware Scaling

Bad:

```text
scaler.fit(all_data)
```

Good:

```text
for each train/test fold:
    scaler.fit(train_features)
    test_features_scaled = scaler.transform(test_features)
```

### 12.4 Walk-Forward Validation

Use time-ordered validation:

```text
Fold 1:
  Train: 2015-2018
  Validate: 2019

Fold 2:
  Train: 2015-2019
  Validate: 2020

Fold 3:
  Train: 2015-2020
  Validate: 2021
```

Optionally use a gap between train and validation if labels overlap.

Example:

```text
If target horizon is 20 trading days, leave a 20-day gap between training end and validation start.
```

---

## 13. Model Evaluation

### 13.1 Regression Metrics

| Metric | Use |
|---|---|
| MAE | Average absolute error |
| RMSE | Penalizes large errors |
| R2 | Explanatory power, often low in markets |
| Spearman rank correlation | Whether ranking is useful |
| Pearson correlation | Linear relationship |
| Directional hit rate | Sign accuracy |

Do not rely only on RMSE. A model can have weak RMSE but useful ranking power.

### 13.2 Classification Metrics

| Metric | Use |
|---|---|
| Accuracy | Simple but can mislead |
| Balanced accuracy | Better with imbalanced classes |
| ROC AUC | Ranking classification quality |
| Precision | Quality of positive signals |
| Recall | Coverage of positive signals |
| Brier score | Probability calibration |
| Calibration curve | Whether 60 percent probabilities win around 60 percent |

### 13.3 Trading Metrics

Prediction metrics are not enough. Backtest the decisions.

| Metric | Meaning |
|---|---|
| CAGR | Annualized growth |
| Annualized volatility | Risk |
| Sharpe ratio | Risk-adjusted return |
| Sortino ratio | Downside-risk adjusted return |
| Max drawdown | Worst peak-to-trough loss |
| Calmar ratio | CAGR / abs(max drawdown) |
| Turnover | Trading activity |
| Average holding period | Strategy behavior |
| Win rate | Percent profitable trades |
| Profit factor | Gross profit / gross loss |
| Exposure | Percent of time invested |
| Net return after costs | Realistic performance |

### 13.4 Model Stability Metrics

Track:

1. Feature importance drift.
2. Prediction distribution drift.
3. Hit rate by year.
4. Sharpe by year.
5. Performance by market regime.
6. Performance by sector.
7. Performance by liquidity bucket.
8. Performance before and after transaction costs.

If a model only worked in one market regime, treat it as fragile.

---

## 14. Backtesting Design

### 14.1 Backtest Event Loop

At each rebalance date:

```text
1. Load data available as of that date.
2. Generate features.
3. Load model trained only on prior dates.
4. Generate predictions.
5. Convert predictions to portfolio weights.
6. Apply position limits.
7. Simulate trades at realistic prices.
8. Subtract commissions, spread, and slippage.
9. Update portfolio value.
10. Store positions, trades, predictions, and metrics.
```

### 14.2 Signal Rules

Examples:

#### Long-Only Top Rank

```text
Every 20 trading days:
  Rank stocks by expected_return_20d
  Buy top 20
  Equal weight each at 5%
  Hold until next rebalance
```

#### Probability Threshold

```text
Buy if:
  probability_up_20d > 0.60
  expected_return_20d > estimated_cost * 3
  predicted_volatility < max_allowed_volatility
```

#### Market-Neutral Long-Short

```text
Every 5 trading days:
  Long top decile by predicted rank
  Short bottom decile by predicted rank
  Sector-neutral weights
  Dollar-neutral portfolio
```

### 14.3 Transaction Costs

Model:

1. Commission.
2. Bid-ask spread.
3. Slippage.
4. Market impact.
5. Borrow cost for shorts.
6. Cash drag.

Simple cost model:

```text
cost = abs(trade_value) * cost_bps / 10000
```

Better cost model:

```text
spread_cost = abs(trade_value) * half_spread_bps / 10000
slippage_cost = abs(trade_value) * slippage_bps / 10000
impact_cost = impact_factor * (trade_shares / average_daily_volume) ^ 2 * trade_value
total_cost = spread_cost + slippage_cost + impact_cost + commission
```

### 14.4 Slippage Assumptions

Use stronger penalties for:

1. Low dollar volume.
2. High volatility.
3. Large order size relative to volume.
4. Market open trades.
5. Short positions.
6. Intraday signals that trade frequently.

### 14.5 Portfolio Constraints

Add constraints:

| Constraint | Example |
|---|---|
| Max single-stock weight | 5 percent |
| Max sector weight | 25 percent |
| Max turnover per rebalance | 50 percent |
| Min dollar volume | USD 10 million average daily volume |
| Max volatility | Exclude top 5 percent volatility names |
| Max drawdown stop | Reduce exposure after severe portfolio drawdown |
| Cash buffer | Keep 1 to 5 percent cash |

---

## 15. Prediction Output Design

### 15.1 Do Not Output Only One Number

Bad:

```text
AAPL expected return: 4.2%
```

Better:

```text
AAPL 20-day forecast:
  Expected return: 4.2%
  10th percentile: -3.8%
  90th percentile: 9.9%
  Probability positive: 62%
  Historical signal sample size: 1,842
  Similar-signal average return: 2.7%
  Similar-signal win rate: 57%
  Current volatility bucket: High
```

### 15.2 Confidence Score

Confidence should not mean certainty. It should summarize model reliability.

Possible inputs:

1. Model agreement across ensemble members.
2. Distance from training distribution.
3. Historical calibration quality.
4. Amount of recent missing data.
5. Liquidity quality.
6. Volatility regime.
7. Feature drift.

Example:

```text
confidence_score = weighted_average(
    ensemble_agreement,
    calibration_quality,
    data_quality_score,
    liquidity_score,
    low_drift_score
)
```

### 15.3 Prediction Storage

Store every prediction, even bad ones.

Why:

1. You can evaluate forecasts later.
2. You can detect degradation.
3. You prevent accidental cherry-picking.
4. You can reproduce reports.

---

## 15A. Trade Suggestions And Bot Setup

This layer turns model output into trade candidates. It should not say "this is the best trade" as if profit is guaranteed. It should say "this is the highest-ranked setup under the current rules, risk limits, and historical evidence."

Default mode should be alerts or paper trading. Live auto-trading should stay disabled until data quality, model quality, broker integration, and risk controls are proven.

### 15A.0 Trading Style Options

The bot should support multiple trading styles, because "good trade" depends on holding period.

| Style | Entry Timing | Exit Timing | Main Data | Default Rule |
|---|---|---|---|---|
| `DAY_TRADE` | Today | Same trading day | Intraday bars, VWAP, volume, spread | Must be flat before close |
| `OVERNIGHT_1D` | Today | Tomorrow or next session | Daily plus intraday confirmation | Smaller size than swing |
| `SWING_5D` | Today | Within about one week | Daily trend, volatility, market regime | Trade only with trend filter |
| `SWING_20D` | Today | Within about one month | Daily trend, relative strength, market regime | Trade only with trend filter |

Minimum behavior:

1. Day trades close before the session ends unless manually overridden.
2. Overnight trades target the next session and use smaller size because gap risk is high.
3. One-week swing trades use 5-trading-day targets and stops.
4. One-month swing trades use 20-trading-day targets and stops.
5. Each style has separate backtests, thresholds, and risk limits.
6. Day-trading rules and margin limits come from the broker/account API when possible, not hard-coded assumptions.

### 15A.0.1 Swing Trade Market Trend Gate

Swing trades must check the broader market before approving a setup.

Required market trend inputs:

| Signal | Bullish Example | Bearish Example |
|---|---|---|
| Benchmark trend | SPY above 50-day and 200-day SMA | SPY below 200-day SMA |
| Benchmark momentum | SPY 20-day return positive | SPY 20-day return negative |
| Volatility regime | VIX below its 60-day or 252-day percentile threshold | VIX unusually high |
| Sector confirmation | Stock sector ETF outperforming SPY | Sector ETF underperforming SPY |
| Market breadth | More stocks above 50-day SMA | Weak breadth |

Swing gate rules:

```text
For long swing trades:
  allow if market_regime is bullish or neutral
  reduce size if market_regime is mixed
  reject if market_regime is bearish

For short swing trades:
  allow only if short mode is enabled and market_regime is bearish or neutral
```

Example:

```text
AAPL SWING_5D candidate:
  Model score: passes
  Stock trend: passes
  Market trend: SPY above 200-day SMA, SPY 20-day return positive
  Sector trend: XLK outperforming SPY
  Result: approved
```

### 15A.1 Trade Setup Output

Each suggested setup should be a complete plan, not only a ticker.

| Field | Meaning |
|---|---|
| `setup_id` | Unique ID for audit and order linking |
| `symbol` | Ticker |
| `as_of_date` | Date/time the setup was generated |
| `side` | `long`, `short`, or `skip` |
| `timeframe` | `day_trade`, `overnight_1d`, `swing_5d`, `swing_20d` |
| `entry_type` | `market_on_open`, `limit`, `stop_entry`, `close_signal` |
| `entry_price` | Planned entry or trigger price |
| `stop_loss` | Price where the setup is invalidated |
| `take_profit` | Optional profit target |
| `trailing_stop` | Optional trailing stop rule |
| `max_holding_days` | Time-based exit |
| `risk_per_share` | `abs(entry_price - stop_loss)` |
| `account_risk_pct` | Percent of account risked if stop hits |
| `position_size_shares` | Suggested share count |
| `position_value` | Estimated notional exposure |
| `expected_return` | Model forecast |
| `probability_up` | Direction probability |
| `reward_to_risk` | Potential reward divided by risk |
| `setup_score` | Composite setup score |
| `confidence_score` | Model/data confidence |
| `invalidation_reason` | Why the setup should be cancelled |
| `order_plan` | Broker-ready order intent, not yet submitted |
| `status` | `candidate`, `approved`, `paper_submitted`, `live_submitted`, `cancelled`, `expired` |

Example:

```text
Setup: AAPL swing_20d long
Entry: Limit 214.50
Stop: 207.20
Target: 229.10
Risk/share: 7.30
Reward/risk: 2.00
Risk budget: 0.50% of account
Suggested size: 6 shares on a USD 10,000 account
Max hold: 20 trading days
Cancel if: close below 200-day SMA or prediction confidence drops below 0.55
Mode: paper trade
```

### 15A.2 What "Best Trade" Means

Rank setups by risk-adjusted opportunity:

```text
setup_score =
  0.25 * expected_return_percentile
+ 0.20 * probability_edge_percentile
+ 0.20 * reward_to_risk_percentile
+ 0.15 * confidence_percentile
+ 0.10 * liquidity_percentile
+ 0.10 * inverse_volatility_percentile
```

Then apply hard filters:

1. Skip if data is stale.
2. Skip if model confidence is too low.
3. Skip if expected return is smaller than estimated trading costs.
4. Skip if reward-to-risk is below the required minimum.
5. Skip if position size would exceed liquidity limits.
6. Skip if portfolio exposure limits would be violated.
7. Skip if the setup already exists and has not expired.

The top remaining setup is the best candidate under the current rules.

### 15A.3 Setup Templates

#### Swing Long Setup

Use when the model expects positive 5-day or 20-day return.

```text
Entry:
  limit near latest close or next open reference

Stop:
  max(latest_close - 2 * ATR_14d, recent_swing_low)

Target:
  entry + 2 * risk_per_share

Exit:
  stop hit, target hit, max holding days reached, or model score drops below threshold
```

#### Momentum Breakout Setup

Use when price and relative strength are strong.

```text
Entry:
  stop entry above recent 20-day high

Stop:
  below breakout level or 2 * ATR_14d below entry

Target:
  trailing stop or 2.5R target

Filters:
  volume above 20-day average
  stock above 50-day and 200-day moving averages
  benchmark regime not bearish
```

#### Mean Reversion Setup

Use only if backtests prove the model handles it well.

```text
Entry:
  limit below current price after excessive short-term drop

Stop:
  below recent low or fixed ATR distance

Target:
  return to short moving average

Filters:
  avoid low liquidity
  avoid severe market-wide selloff unless specifically tested
```

#### Short Setup

Shorting adds borrow costs, recalls, and theoretically unlimited loss. Keep disabled until the long-only system is stable.

```text
Entry:
  only after explicit short-selling mode is enabled

Stop:
  mandatory hard stop

Size:
  smaller risk budget than long trades

Filters:
  borrow availability known
  no hard-to-borrow warning
  portfolio short exposure limit passes
```

### 15A.4 Position Sizing

Use risk-based sizing:

```text
account_risk_dollars = account_equity * account_risk_pct
risk_per_share = abs(entry_price - stop_loss)
raw_shares = floor(account_risk_dollars / risk_per_share)
max_value_shares = floor(max_position_value / entry_price)
liquidity_shares = floor(average_daily_volume * max_adv_pct)
position_size = min(raw_shares, max_value_shares, liquidity_shares)
```

Minimum defaults:

```text
account_risk_pct = 0.005
max_position_weight = 0.05
max_adv_pct = 0.01
min_reward_to_risk = 1.5
```

### 15A.5 Bot Modes

| Mode | Behavior |
|---|---|
| `OFF` | Generate no trade setups |
| `ALERT_ONLY` | Show suggested setups, no orders |
| `PAPER` | Send orders to a paper broker |
| `LIVE_WITH_CONFIRM` | Build live orders but require human approval |
| `LIVE_AUTO` | Submit live orders automatically after all gates pass |

Start with `ALERT_ONLY`, then `PAPER`. Do not use `LIVE_AUTO` until paper results match backtest assumptions closely enough.

### 15A.6 Bot Architecture

```text
Predictions
    |
    v
Setup Builder
    |
    v
Risk Gate
    |
    v
Order Builder
    |
    v
Broker Adapter
    |
    v
Execution Journal
    |
    v
Reconciliation
```

Responsibilities:

| Component | Responsibility |
|---|---|
| `Setup Builder` | Convert predictions into setup candidates |
| `Risk Gate` | Reject setups that break data, model, account, or portfolio rules |
| `Order Builder` | Convert approved setups into broker-ready order intents |
| `Broker Adapter` | Paper or live implementation for submit/cancel/status |
| `Execution Journal` | Store every setup, order, fill, cancel, and error |
| `Reconciliation` | Compare local state with broker state |

### 15A.7 Broker Adapter Contract

Keep the adapter small:

```python
class Broker:
    def get_account(self): ...
    def get_positions(self): ...
    def submit_order(self, order): ...
    def cancel_order(self, broker_order_id): ...
    def get_order(self, broker_order_id): ...
```

Do not build one adapter per imagined broker. Start with paper trading, then add one real broker only when needed.

### 15A.8 Order Plan Rules

Prefer bracket-style plans when the broker supports them:

```text
Parent order:
  buy 6 AAPL limit 214.50

Attached exit orders:
  sell 6 AAPL stop 207.20
  sell 6 AAPL limit 229.10
```

Rules:

1. Every live entry must have an exit plan.
2. Every order needs a client-generated ID.
3. Never submit duplicate orders for the same active setup.
4. Cancel expired setups before creating new ones.
5. Use limit orders by default unless the strategy explicitly requires market orders.
6. Reconcile broker state before submitting new orders.

### 15A.9 Risk Gate Rules

Reject a setup if:

1. Latest market data is stale.
2. Price is missing, zero, or outside sanity bounds.
3. Model ID is not approved for trading.
4. Backtest net Sharpe is below the required threshold.
5. Paper-trading performance is below the required threshold.
6. Setup score is below the minimum.
7. Reward-to-risk is below the minimum.
8. Stop-loss distance is too tight or too wide.
9. Position size is zero.
10. Portfolio exposure would exceed limits.
11. Daily loss limit is already hit.
12. Open order already exists for the symbol/setup.
13. Market is closed and extended-hours trading is disabled.

### 15A.10 Bot Loop Pseudocode

```python
def run_trading_cycle(as_of):
    predictions = load_latest_predictions(as_of)
    candidates = build_trade_setups(predictions)
    approved = [setup for setup in candidates if risk_gate_allows(setup)]
    ranked = sorted(approved, key=lambda setup: setup.setup_score, reverse=True)

    for setup in ranked[:MAX_NEW_SETUPS_PER_CYCLE]:
        save_setup(setup)

        if BOT_MODE == "ALERT_ONLY":
            send_alert(setup)
            continue

        order = build_order_plan(setup)

        if BOT_MODE == "PAPER":
            paper_broker.submit_order(order)
        elif BOT_MODE == "LIVE_WITH_CONFIRM":
            queue_for_manual_approval(order)
        elif BOT_MODE == "LIVE_AUTO":
            live_broker.submit_order(order)

        journal_order_intent(setup, order)
```

### 15A.11 CLI Commands

```text
stock-analyzer setups --as-of latest --top 10
stock-analyzer setups --symbol AAPL --as-of latest
stock-analyzer bot-cycle --mode alert_only
stock-analyzer bot-cycle --mode paper
stock-analyzer approve-order --setup-id SETUP_ID
stock-analyzer cancel-setup --setup-id SETUP_ID
stock-analyzer reconcile-broker
stock-analyzer trading-journal --since 2026-01-01
```

### 15A.12 Minimum Bot Safety Defaults

```yaml
bot:
  mode: ALERT_ONLY
  enabled_trade_styles: [DAY_TRADE, OVERNIGHT_1D, SWING_5D, SWING_20D]
  max_new_setups_per_cycle: 3
  max_open_positions: 5
  max_position_weight: 0.05
  max_sector_weight: 0.25
  max_portfolio_beta: 1.25
  account_risk_pct_per_trade: 0.005
  max_total_risk_if_all_stops_hit: 0.03
  daily_loss_limit_pct: 0.02
  min_reward_to_risk: 1.5
  min_confidence_score: 0.55
  max_spread_bps: 20
  max_slippage_bps: 25
  allow_shorts: false
  allow_extended_hours: false
  require_manual_approval_for_live: true

trade_styles:
  day_trade:
    max_holding_minutes: 390
    flatten_before_close_minutes: 10
    require_intraday_spread_check: true
  overnight_1d:
    horizon_days: 1
    max_position_weight: 0.03
    require_gap_risk_check: true
  swing_5d:
    horizon_days: 5
    require_market_trend_gate: true
    reduce_size_in_mixed_market: true
  swing_20d:
    horizon_days: 20
    require_market_trend_gate: true
    reduce_size_in_mixed_market: true
```

### 15A.13 Comprehensive Bot Analysis Gates

"No holes" should mean the bot checks every category it can measure before suggesting or placing a trade. It does not mean the bot can eliminate market risk.

Every setup should pass through these gates:

| Gate | What It Checks | Action If Failed |
|---|---|---|
| Data integrity | Fresh prices, valid OHLCV, no duplicate bars, adjusted price sanity | Reject |
| Universe eligibility | Tradable symbol, not delisted, not halted, enough history | Reject |
| Liquidity | Dollar volume, spread, volume participation, partial-fill risk | Reject or reduce size |
| Volatility | ATR, realized volatility, gap risk, abnormal range expansion | Reject or reduce size |
| Market regime | SPY/QQQ trend, volatility regime, breadth, risk-on/risk-off state | Required for swing trades |
| Sector regime | Sector ETF trend and relative strength | Reject weak long setups |
| Stock trend | Moving averages, relative strength, drawdown, momentum | Style-specific |
| Prediction quality | Expected return, probability, interval width, calibration, model drift | Reject low-confidence setups |
| Event risk | Earnings date, dividend date, split date, known halt, FOMC/CPI if enabled | Reject or reduce size |
| Portfolio risk | Existing positions, correlation, sector exposure, open orders | Reject or resize |
| Account risk | Buying power, margin, cash, daily loss limit, unsettled cash if relevant | Reject |
| Regulatory/broker constraints | Short locate, margin rules, day-trade/intraday requirements, order type support | Reject |
| Execution quality | Spread, slippage estimate, limit distance, market open/close risk | Reject or use safer order |
| Exit plan | Stop, target, max hold, invalidation rule, cancel rule | Reject |
| Monitoring | Can the bot watch the trade and reconcile broker state? | Reject live trading |

The setup record should store the result of every gate:

```text
gate_results = {
  "data_integrity": "pass",
  "market_regime": "pass",
  "liquidity": "reduce_size",
  "event_risk": "reject_earnings_tomorrow"
}
```

### 15A.14 Required Inputs By Trading Style

| Input | Day Trade | Overnight 1D | Swing 5D | Swing 20D |
|---|---:|---:|---:|---:|
| Intraday bars | Required | Useful | Optional | Optional |
| Daily OHLCV | Required | Required | Required | Required |
| Bid/ask spread | Required | Required | Useful | Useful |
| Market trend | Useful | Required | Required | Required |
| Sector trend | Useful | Useful | Required | Required |
| Earnings/dividend calendar | Required | Required | Required | Required |
| Gap risk | Useful | Required | Required | Required |
| Liquidity screen | Required | Required | Required | Required |
| Broker buying power | Required | Required | Required | Required |
| Same-day flatten rule | Required | Not allowed unless style changes | Not allowed unless stop hit | Not allowed unless stop hit |

### 15A.15 Style-Specific Trade Logic

#### Day Trade

Goal: enter and exit during the same session.

Required checks:

1. Spread is below maximum.
2. Intraday volume is above minimum.
3. Price is not halted or in limit-up/limit-down state.
4. Market is open and not near a scheduled close.
5. Broker buying power and intraday margin pass.
6. Stop and target can be monitored in real time.
7. Position is flattened before close.

Default exits:

```text
Exit if stop hit.
Exit if target hit.
Exit if time stop hit.
Exit N minutes before market close.
Exit if spread widens beyond limit.
```

#### Overnight 1D

Goal: buy today and sell tomorrow or the next session.

Required checks:

1. Next-session gap risk is acceptable.
2. No earnings, split, or major known event before planned exit unless strategy explicitly handles it.
3. Expected return is large enough to justify overnight risk.
4. Position size is smaller than normal swing size.
5. Stop plan accounts for gap-through-stop risk.

Default exits:

```text
Exit next session if target hit.
Exit next session if model score drops.
Exit at max hold of 1 trading day.
```

#### Swing 5D

Goal: hold up to about one trading week.

Required checks:

1. Market trend gate is bullish or neutral for longs.
2. Sector trend confirms or is at least not strongly negative.
3. Stock has positive relative strength or a tested mean-reversion signal.
4. Stop distance is based on ATR or recent structure.
5. Earnings/event risk is acceptable inside the holding window.

Default exits:

```text
Exit if stop hit.
Exit if target hit.
Exit if market regime turns bearish.
Exit after 5 trading days.
```

#### Swing 20D

Goal: hold up to about one trading month.

Required checks:

1. Market trend gate is bullish for long setups, not merely neutral.
2. Sector trend confirms the trade.
3. Stock is above major moving-average filters unless using a tested mean-reversion profile.
4. Expected return beats risk and cost by a wide margin.
5. Correlation with existing portfolio positions is acceptable.

Default exits:

```text
Exit if stop hit.
Exit if target hit.
Exit if market regime turns bearish.
Exit if stock closes below invalidation level.
Exit after 20 trading days.
```

### 15A.16 Market Regime Model

Use a simple regime classifier first.

| Regime | Conditions | Bot Behavior |
|---|---|---|
| `BULLISH` | SPY above 50-day and 200-day SMA, positive 20-day return, volatility normal | Allow long swing trades |
| `NEUTRAL` | Mixed trend or mixed breadth | Allow smaller 1D and 5D trades |
| `BEARISH` | SPY below 200-day SMA or breadth weak with high volatility | Reject long swing trades |
| `PANIC` | Circuit-breaker risk, extreme VIX, broad selloff | Stop new trades |

Minimal formula:

```text
market_score =
  0.30 * spy_trend_score
+ 0.20 * qqq_trend_score
+ 0.20 * breadth_score
+ 0.15 * inverse_vix_percentile
+ 0.15 * sector_confirmation_score
```

Suggested thresholds:

```text
market_score >= 0.70 -> BULLISH
0.45 to 0.69 -> NEUTRAL
0.20 to 0.44 -> BEARISH
below 0.20 -> PANIC
```

### 15A.17 Event Risk Gate

Known scheduled events can dominate a short-term setup.

Check:

1. Earnings date.
2. Ex-dividend date.
3. Split date.
4. Known corporate action.
5. Known trading halt.
6. FOMC/CPI/NFP dates if macro calendar is enabled.
7. Index rebalance dates if trading index-heavy names.

Rules:

```text
Day trade:
  allow earnings-day trades only if explicitly backtested.

Overnight 1D:
  reject if earnings or major event occurs before planned exit.

Swing 5D and Swing 20D:
  reject or reduce size if earnings occurs inside holding window.
```

### 15A.18 Portfolio-Aware Trade Selection

The best individual setup may be bad for the portfolio.

Before approving a setup, check:

1. Current position in same symbol.
2. Existing open order in same symbol.
3. Sector exposure after the trade.
4. Correlation with current holdings.
5. Portfolio beta after the trade.
6. Total cash committed.
7. Worst-case loss if all stops hit.
8. Daily, weekly, and monthly loss limits.

Hard defaults:

```text
max_open_positions = 5
max_symbol_weight = 0.05
max_sector_weight = 0.25
max_portfolio_beta = 1.25
max_total_risk_if_all_stops_hit = 0.03
max_daily_realized_loss = 0.02
```

### 15A.19 Execution And Order Safety

Order type matters as much as signal quality.

Rules:

1. Use limit orders by default.
2. Use market orders only for forced exits or explicitly tested day-trade logic.
3. Use stop-limit orders only when missed exits are acceptable.
4. Use stop-market orders only when getting out matters more than fill price.
5. Do not trade if spread is too wide.
6. Do not trade if estimated slippage erases the edge.
7. Do not submit new live orders unless broker reconciliation succeeded.
8. Use client order IDs for idempotency.
9. Cancel stale unfilled entries.
10. Log partial fills and update stops/targets to the filled size.

### 15A.20 Short Selling Gate

Keep short selling disabled by default.

Enable only if:

1. Broker confirms shares are borrowable.
2. Borrow fee is known and included in expected return.
3. Regulation SHO marking and locate requirements are handled by the broker/order flow.
4. Short-sale price restriction state is checked.
5. Position size is smaller than equivalent long trades.
6. Hard stop is mandatory.

### 15A.21 Bot Self-Audit

The bot should explain every action and every skip.

For every cycle, store:

1. Data timestamp.
2. Model ID and feature set ID.
3. Market regime.
4. Candidate count.
5. Rejected setup count by reason.
6. Approved setup count.
7. Orders submitted.
8. Orders skipped.
9. Broker reconciliation status.
10. Errors.

Example cycle summary:

```text
Candidates: 42
Rejected:
  11 low confidence
  8 bearish market regime
  6 earnings inside hold window
  5 spread too wide
  3 portfolio exposure
Approved: 3
Submitted: 0
Mode: ALERT_ONLY
```

### 15A.22 No-Trade Is A Valid Output

The bot should often say no.

No-trade conditions:

1. Market regime is panic.
2. Data is stale.
3. Broker reconciliation failed.
4. Daily loss limit hit.
5. Model confidence is poor.
6. Prediction interval is wider than acceptable.
7. Spreads or slippage are too high.
8. The best setup does not beat cash after costs.

This is a feature, not a bug.

---

## 16. Scoring System

Create a numerical stock score that combines performance, risk, and prediction.

### 16.1 Example Component Scores

| Component | Weight | Direction |
|---|---:|---|
| Expected return rank | 30 percent | Higher better |
| Probability positive | 15 percent | Higher better |
| Relative strength | 15 percent | Higher better |
| Volatility penalty | 10 percent | Lower better |
| Drawdown penalty | 10 percent | Lower better |
| Liquidity score | 10 percent | Higher better |
| Model confidence | 10 percent | Higher better |

### 16.2 Example Score Formula

```text
score =
  0.30 * expected_return_percentile
+ 0.15 * probability_up_percentile
+ 0.15 * relative_strength_percentile
+ 0.10 * inverse_volatility_percentile
+ 0.10 * inverse_drawdown_percentile
+ 0.10 * liquidity_percentile
+ 0.10 * confidence_percentile
```

Report the components separately. A single score without explanation is not enough.

---

## 17. Reports And User Interface

### 17.1 CLI Commands

Suggested commands:

```text
stock-analyzer ingest --symbols AAPL MSFT NVDA --start 2015-01-01
stock-analyzer quality-check --symbols all
stock-analyzer build-features --feature-set daily_v1
stock-analyzer train --model-profile gradient_boosting_20d
stock-analyzer predict --as-of latest --horizon 20
stock-analyzer backtest --strategy top_rank_20d
stock-analyzer report --symbol AAPL --as-of latest
stock-analyzer rank --universe sp500 --horizon 20
```

### 17.2 Professional Broker-Style Dashboard

The dashboard should feel like a serious brokerage workstation: dense, fast to scan, quiet, and built around decisions. Avoid marketing-style hero sections, decorative cards, oversized text, and vague AI summaries.

Default layout:

```text
+--------------------------------------------------------------------------------+
| Top Bar: account mode, market status, buying power, P/L, data freshness, alerts |
+------------+-------------------------------+-----------------------------------+
| Watchlist  | Chart + indicators             | Trade Setup / Order Ticket        |
| Rankings   | OHLCV, VWAP, MA, volume        | Entry, stop, target, size, gates  |
| Filters    |                               |                                   |
+------------+-------------------------------+-----------------------------------+
| Positions / Open Orders / Bot Journal / Risk / Model Diagnostics               |
+--------------------------------------------------------------------------------+
```

Core UI rules:

1. Always show whether the system is in `ALERT_ONLY`, `PAPER`, `LIVE_WITH_CONFIRM`, or `LIVE_AUTO`.
2. Always show data freshness and market status.
3. Always show account risk before any order action.
4. Every suggested trade must show entry, stop, target, size, risk, confidence, and rejection/pass gates.
5. Use professional trading colors: restrained green/red for P/L and direction, neutral gray backgrounds, high contrast text.
6. Tables should support sorting, filtering, pinned columns, compact rows, and keyboard-friendly scanning.
7. The order ticket must default to paper or manual approval, never silent live execution.
8. A `NO_TRADE` state should look intentional, with rejection reasons and next valid check time.
9. Mobile can be read-only for monitoring; do serious order entry on desktop first.

### 17.3 Dashboard Pages

| Page | Contents |
|---|---|
| Command Center | Market status, account snapshot, P/L, risk limits, bot mode, alerts |
| Watchlist | Live quotes, trend, volume, spread, prediction score, setup status |
| Trade Setups | Ranked day trade, overnight, 5-day swing, and 20-day swing candidates |
| Chart Workspace | Candles, volume, VWAP, moving averages, ATR, support/resistance, events |
| Order Ticket | Entry, stop, target, position size, order type, estimated cost, approval |
| Portfolio | Positions, exposure, sector weights, beta, drawdown, open risk |
| Open Orders | Working orders, partial fills, cancels, broker status, client order IDs |
| Bot Journal | Every cycle, every setup, gate results, skips, submitted orders, errors |
| Backtests | Strategy equity curves, drawdowns, turnover, costs, regime breakdown |
| Model Diagnostics | Feature importance, calibration, drift, prediction distribution |
| Data Quality | Missing bars, stale data, split issues, provider errors |
| Prediction Audit | Past predictions versus realized outcomes |

### 17.4 Command Center Widgets

| Widget | Purpose |
|---|---|
| Market Regime | `BULLISH`, `NEUTRAL`, `BEARISH`, or `PANIC` with score components |
| Bot Mode | Current mode plus one-click pause |
| Account Snapshot | Cash, buying power, equity, day P/L, open risk |
| Data Freshness | Last successful market data, feature, prediction, and broker sync |
| Risk Limits | Daily loss, max exposure, max open positions, sector exposure |
| Best Setups | Top approved setup per style |
| Rejection Summary | Why the bot is not trading |
| Alerts | Stale data, failed broker sync, limit breaches, model drift |

### 17.5 Trade Setup Ticket

The trade ticket should be the most polished part of the app.

Required fields:

1. Symbol, side, style, timeframe.
2. Entry type and entry price.
3. Stop loss, target, trailing stop if enabled.
4. Max holding time.
5. Suggested shares and position value.
6. Account risk dollars and percent.
7. Reward-to-risk.
8. Expected return and probability.
9. Confidence score and model ID.
10. Market regime and sector confirmation.
11. Gate checklist with pass/reduce/reject states.
12. Estimated spread, slippage, and total cost.
13. Order preview before submit.

Actions:

```text
Approve Paper Order
Queue Live Approval
Reject Setup
Edit Size
Cancel Setup
View Audit Trail
```

Live auto-submit should not be a visible primary button. It belongs in configuration and should require explicit mode change plus passing gates.

### 17.6 Broker-Style Visual Details

Use:

1. Compact top navigation with market/account state.
2. Left rail for watchlists and filters.
3. Dense tables with fixed headers.
4. Sparklines in watchlists.
5. Candlestick chart as the central workspace.
6. Color-coded but text-labeled statuses.
7. Small badges for `PASS`, `REDUCE`, `REJECT`, `STALE`, `PAPER`, `LIVE`.
8. Right-side order ticket drawer.
9. Bottom activity blotter for orders and bot events.
10. Clear disabled states for unsafe actions.

Avoid:

1. Hero sections.
2. Decorative cards inside cards.
3. Giant AI chat bubbles as the main workflow.
4. Hiding risk warnings behind hover-only UI.
5. Making green/red the only indicator of meaning.

### 17.7 Stock Detail Report

For each symbol:

1. Price and volume chart.
2. Cumulative return versus benchmark.
3. Rolling volatility.
4. Drawdown chart.
5. Risk metrics.
6. Current feature snapshot.
7. Forecast table by horizon.
8. Similar historical situations.
9. Backtested signal behavior.
10. Data quality warnings.

### 17.8 Ranking Table Columns

| Column | Meaning |
|---|---|
| Symbol | Ticker |
| Last close | Latest close |
| 20d expected return | Model forecast |
| Probability up | Classification probability |
| Prediction interval | Uncertainty |
| Score | Composite score |
| Volatility | Current risk |
| Max drawdown 1y | Recent downside |
| Relative strength | Versus benchmark |
| Liquidity | Dollar volume |
| Confidence | Reliability score |
| Warnings | Data or model warnings |

### 17.9 Dashboard MVP

Build the first dashboard with the fewest screens that still feel professional:

1. Command Center.
2. Watchlist and rankings table.
3. Chart workspace.
4. Trade setup ticket.
5. Bot journal.

Skipped until later:

1. Custom layout builder.
2. Multi-monitor workspace saving.
3. Advanced hotkeys.
4. Mobile order entry.
5. Real-time streaming if polling is enough for the selected trade styles.

---

## 18. Database Design

### 18.1 DuckDB Tables

#### `prices_daily`

```sql
CREATE TABLE prices_daily (
    symbol VARCHAR,
    date DATE,
    open DOUBLE,
    high DOUBLE,
    low DOUBLE,
    close DOUBLE,
    adjusted_close DOUBLE,
    volume BIGINT,
    vwap DOUBLE,
    transactions BIGINT,
    split_factor DOUBLE,
    dividend DOUBLE,
    source VARCHAR,
    ingested_at TIMESTAMP,
    PRIMARY KEY (symbol, date, source)
);
```

#### `features_daily`

```sql
CREATE TABLE features_daily (
    symbol VARCHAR,
    as_of_date DATE,
    feature_set_id VARCHAR,
    feature_name VARCHAR,
    feature_value DOUBLE,
    created_at TIMESTAMP,
    PRIMARY KEY (symbol, as_of_date, feature_set_id, feature_name)
);
```

For performance, also store a wide feature matrix as Parquet:

```text
data/processed/features/daily_v1/year=2025/part.parquet
```

#### `model_runs`

```sql
CREATE TABLE model_runs (
    model_id VARCHAR PRIMARY KEY,
    model_type VARCHAR,
    feature_set_id VARCHAR,
    target_name VARCHAR,
    train_start DATE,
    train_end DATE,
    validation_start DATE,
    validation_end DATE,
    metrics_json VARCHAR,
    parameters_json VARCHAR,
    artifact_path VARCHAR,
    created_at TIMESTAMP
);
```

#### `predictions`

```sql
CREATE TABLE predictions (
    prediction_id VARCHAR PRIMARY KEY,
    symbol VARCHAR,
    as_of_date DATE,
    horizon_days INTEGER,
    expected_return DOUBLE,
    probability_up DOUBLE,
    predicted_volatility DOUBLE,
    lower_interval DOUBLE,
    upper_interval DOUBLE,
    confidence_score DOUBLE,
    model_id VARCHAR,
    feature_set_id VARCHAR,
    created_at TIMESTAMP
);
```

#### `trade_setups`

```sql
CREATE TABLE trade_setups (
    setup_id VARCHAR PRIMARY KEY,
    symbol VARCHAR,
    as_of_date TIMESTAMP,
    side VARCHAR,
    timeframe VARCHAR,
    entry_type VARCHAR,
    entry_price DOUBLE,
    stop_loss DOUBLE,
    take_profit DOUBLE,
    max_holding_days INTEGER,
    position_size_shares DOUBLE,
    position_value DOUBLE,
    account_risk_pct DOUBLE,
    reward_to_risk DOUBLE,
    setup_score DOUBLE,
    confidence_score DOUBLE,
    market_regime VARCHAR,
    gate_results_json VARCHAR,
    rejection_reason VARCHAR,
    status VARCHAR,
    prediction_id VARCHAR,
    created_at TIMESTAMP
);
```

#### `order_intents`

```sql
CREATE TABLE order_intents (
    order_intent_id VARCHAR PRIMARY KEY,
    setup_id VARCHAR,
    mode VARCHAR,
    broker VARCHAR,
    symbol VARCHAR,
    side VARCHAR,
    order_type VARCHAR,
    quantity DOUBLE,
    limit_price DOUBLE,
    stop_price DOUBLE,
    time_in_force VARCHAR,
    broker_order_id VARCHAR,
    status VARCHAR,
    submitted_at TIMESTAMP,
    updated_at TIMESTAMP
);
```

#### `backtest_runs`

```sql
CREATE TABLE backtest_runs (
    backtest_id VARCHAR PRIMARY KEY,
    strategy_name VARCHAR,
    model_id VARCHAR,
    universe_name VARCHAR,
    start_date DATE,
    end_date DATE,
    assumptions_json VARCHAR,
    metrics_json VARCHAR,
    created_at TIMESTAMP
);
```

---

## 19. Configuration Design

### 19.1 Example `config/default.yaml`

```yaml
project:
  name: stock-performance-analyzer
  timezone: America/New_York
  trading_days_per_year: 252

storage:
  duckdb_path: data/stock_analyzer.duckdb
  parquet_root: data/processed
  raw_root: data/raw

data:
  default_provider: polygon
  price_adjustment: adjusted
  min_history_days: 504
  market_calendar: XNYS

universe:
  name: liquid_us_large_mid
  min_average_dollar_volume: 10000000
  min_price: 5
  exclude_etfs: false

features:
  feature_set_id: daily_v1
  lookbacks: [5, 10, 20, 60, 120, 252]
  lag_features_by_days: 1

prediction:
  horizons: [1, 5, 20, 60]
  target_type: future_return

training:
  validation_method: walk_forward
  test_size_days: 252
  gap_days: 20
  retrain_frequency_days: 20

backtest:
  initial_cash: 100000
  rebalance_frequency_days: 20
  cost_bps: 5
  max_position_weight: 0.05
  max_turnover_per_rebalance: 0.50

bot:
  mode: ALERT_ONLY
  max_new_setups_per_cycle: 3
  max_open_positions: 5
  max_position_weight: 0.05
  account_risk_pct_per_trade: 0.005
  daily_loss_limit_pct: 0.02
  min_reward_to_risk: 1.5
  min_confidence_score: 0.55
  allow_shorts: false
  allow_extended_hours: false
  require_manual_approval_for_live: true
```

### 19.2 Environment Variables

`.env.example`:

```text
POLYGON_API_KEY=
NASDAQ_DATA_LINK_API_KEY=
LOG_LEVEL=INFO
```

Never commit real API keys.

---

## 20. Implementation Plan

### Phase 1: Data Foundation

Build:

1. Project structure.
2. Config loader.
3. Logging.
4. Provider interface.
5. CSV provider for simple local testing.
6. One real market data provider.
7. Raw data storage.
8. Normalized daily price table.
9. Data quality report.

Exit criteria:

1. You can ingest 10 symbols from 2015 to present.
2. You can detect missing and invalid OHLCV rows.
3. You can save clean daily data to Parquet or DuckDB.
4. You can reproduce the same dataset from raw files.

### Phase 2: Analytics

Build:

1. Return calculations.
2. Volatility metrics.
3. Drawdown metrics.
4. Benchmark comparison.
5. Liquidity metrics.
6. Single-stock Markdown report.

Exit criteria:

1. You can run `stock-analyzer report --symbol AAPL`.
2. The report includes return, volatility, Sharpe, beta, max drawdown, and benchmark comparison.
3. Tests prove formulas are correct on toy data.

### Phase 3: Feature Pipeline

Build:

1. Feature registry.
2. Rolling return features.
3. Trend features.
4. Volatility features.
5. Volume features.
6. Relative strength features.
7. Lag enforcement.
8. Feature quality checks.

Exit criteria:

1. Feature matrix has no future data.
2. Feature generation works for multiple symbols.
3. Missing values are expected and documented.
4. Tests catch accidental unlagged features.

### Phase 4: Targets And Baselines

Build:

1. Future return targets.
2. Direction targets.
3. Rank targets.
4. Baseline predictors.
5. Time-based train/validation splits.

Exit criteria:

1. You can train and evaluate zero-return and historical-mean baselines.
2. Targets are aligned correctly with features.
3. Walk-forward validation produces fold metrics.

### Phase 5: Machine Learning Models

Build:

1. Ridge regression.
2. Logistic regression.
3. Random forest.
4. Gradient boosting.
5. Model registry.
6. Prediction storage.
7. Calibration diagnostics.

Exit criteria:

1. Models are compared against baselines.
2. Every model has a saved artifact and metrics.
3. Predictions include uncertainty or confidence.
4. Validation uses only past data.

### Phase 6: Backtesting

Build:

1. Signal generation from predictions.
2. Portfolio sizing.
3. Transaction cost model.
4. Rebalance engine.
5. Backtest metrics.
6. Backtest report.

Exit criteria:

1. You can backtest a top-ranked-stock strategy.
2. Results include net returns after costs.
3. Turnover, drawdown, and exposure are reported.
4. Backtest does not use future-trained models.

### Phase 7: Professional Dashboard

Build:

1. Command Center page.
2. Watchlist and rankings table.
3. Chart workspace.
4. Trade setup ticket.
5. Portfolio and risk panel.
6. Open orders panel.
7. Bot journal.
8. Model/data health panels.

Exit criteria:

1. User can rank stocks by model score.
2. User can inspect one stock in detail.
3. User can see model health and recent prediction accuracy.
4. User can export a report.
5. User can review a complete trade setup before paper or live approval.
6. Unsafe actions are disabled with visible reasons.
7. Dashboard clearly shows bot mode, market status, data freshness, and account risk.

### Phase 8: Trade Setup And Paper Bot

Build:

1. Setup builder.
2. Risk gate.
3. Position sizing.
4. Order intent builder.
5. Paper broker.
6. Trading journal.
7. Broker reconciliation stub.
8. Separate trade-style rules for day trades, overnight trades, 5-day swings, and 20-day swings.
9. Market trend gate for swing trades.
10. Comprehensive gate results for data, liquidity, volatility, events, portfolio, account, broker, and execution checks.
11. Bot self-audit report for every cycle.

Exit criteria:

1. User can view top suggested setups.
2. Every setup includes entry, stop, target, size, risk, and invalidation rule.
3. Paper orders can be submitted and journaled.
4. Duplicate setups and orders are blocked.
5. Live mode cannot run without explicit config change and manual approval.
6. Swing setups show whether market trend approved, reduced, or rejected the trade.
7. Day-trade setups include a same-day flatten rule.
8. Every rejected setup has a stored rejection reason.

### Phase 9: Monitoring

Build:

1. Data freshness checks.
2. Prediction drift checks.
3. Model performance tracking.
4. Alert when data is stale.
5. Alert when model calibration degrades.
6. Scheduled retraining.

Exit criteria:

1. The system can tell when it should not trust itself.
2. Old predictions are compared with realized outcomes.
3. Model degradation is visible in reports.

---

## 21. Core Pseudocode

### 21.1 Ingestion

```python
def ingest_daily_prices(symbols, start_date, end_date, provider):
    for symbol in symbols:
        raw_response = provider.fetch_daily_prices(symbol, start_date, end_date)
        save_raw_response(provider.name, "daily_prices", symbol, raw_response)

        normalized = normalize_daily_prices(raw_response, symbol, provider.name)
        validate_daily_prices(normalized)
        write_prices_daily(normalized)
```

### 21.2 Feature Generation

```python
def build_features(prices, benchmarks, as_of_dates):
    features = []

    for symbol, symbol_prices in prices.groupby("symbol"):
        df = symbol_prices.sort_values("date")

        df["ret_1d"] = df["adjusted_close"].pct_change(1)
        df["ret_5d"] = df["adjusted_close"].pct_change(5)
        df["ret_20d"] = df["adjusted_close"].pct_change(20)
        df["volatility_20d"] = df["ret_1d"].rolling(20).std() * sqrt(252)
        df["sma_50_ratio"] = df["adjusted_close"] / df["adjusted_close"].rolling(50).mean()
        df["sma_200_ratio"] = df["adjusted_close"] / df["adjusted_close"].rolling(200).mean()
        df["volume_z_20d"] = zscore_rolling(df["volume"], window=20)

        feature_columns = [
            "ret_1d",
            "ret_5d",
            "ret_20d",
            "volatility_20d",
            "sma_50_ratio",
            "sma_200_ratio",
            "volume_z_20d",
        ]

        # Shift features so prediction uses only data that would be known.
        df[feature_columns] = df[feature_columns].shift(1)
        features.append(df[["symbol", "date"] + feature_columns])

    return concatenate(features)
```

### 21.3 Target Creation

```python
def build_future_return_target(prices, horizon_days):
    df = prices.sort_values(["symbol", "date"])
    df[f"future_return_{horizon_days}d"] = (
        df.groupby("symbol")["adjusted_close"].shift(-horizon_days)
        / df["adjusted_close"]
        - 1
    )
    return df[["symbol", "date", f"future_return_{horizon_days}d"]]
```

### 21.4 Walk-Forward Training

```python
def walk_forward_train(dataset, model_factory, folds):
    results = []

    for fold in folds:
        train = dataset[(dataset.date >= fold.train_start) & (dataset.date <= fold.train_end)]
        valid = dataset[(dataset.date >= fold.valid_start) & (dataset.date <= fold.valid_end)]

        x_train, y_train = split_xy(train)
        x_valid, y_valid = split_xy(valid)

        pipeline = make_pipeline(
            imputer_fitted_on_train_only(),
            scaler_fitted_on_train_only(),
            model_factory(),
        )

        pipeline.fit(x_train, y_train)
        predictions = pipeline.predict(x_valid)
        metrics = evaluate_predictions(y_valid, predictions)

        results.append({
            "fold": fold.name,
            "metrics": metrics,
            "model": pipeline,
        })

    return results
```

### 21.5 Prediction

```python
def predict_latest(symbols, as_of_date, model_id, feature_set_id):
    model = load_model(model_id)
    features = load_features(symbols, as_of_date, feature_set_id)
    data_quality = load_data_quality_scores(symbols, as_of_date)

    raw_predictions = model.predict(features)
    intervals = estimate_prediction_intervals(model, features)
    confidence = compute_confidence(model, features, data_quality)

    return format_prediction_records(
        symbols=symbols,
        as_of_date=as_of_date,
        raw_predictions=raw_predictions,
        intervals=intervals,
        confidence=confidence,
        model_id=model_id,
        feature_set_id=feature_set_id,
    )
```

### 21.6 Backtest

```python
def run_backtest(dates, universe, strategy, initial_cash):
    portfolio = Portfolio(cash=initial_cash)
    history = []

    for date in dates:
        if is_rebalance_date(date):
            predictions = load_predictions(universe, as_of_date=date)
            target_weights = strategy.allocate(predictions)
            trades = portfolio.rebalance(target_weights, prices_as_of=date)
            costs = estimate_transaction_costs(trades)
            portfolio.apply_trades(trades, costs)

        portfolio.mark_to_market(prices_as_of=date)
        history.append(portfolio.snapshot(date))

    return calculate_backtest_metrics(history)
```

---

## 22. Testing Strategy

### 22.1 Unit Tests

Test:

1. Return calculations.
2. Annualization formulas.
3. Drawdown calculations.
4. Rolling feature calculations.
5. Target alignment.
6. Cost model.
7. Portfolio weight constraints.

### 22.2 Leakage Tests

Create toy data where future leakage is obvious.

Example:

```text
close = [100, 101, 102, 103, 104]
future_return_1d on day 1 should use day 2
features on day 1 must not use day 2
```

Test:

1. Features are shifted.
2. Scalers fit only on training folds.
3. Validation dates are after training dates.
4. Gap is enforced when target horizons overlap.

### 22.3 Data Quality Tests

Use intentionally bad rows:

1. Negative close.
2. High below close.
3. Duplicate date.
4. Missing date.
5. Zero volume.
6. Split-like price drop without corporate action.

### 22.4 Backtest Tests

Verify:

1. Portfolio weights sum correctly.
2. Costs reduce returns.
3. No trades occur for unavailable prices.
4. Cash cannot go negative unless margin is explicitly enabled.
5. Delisted or missing symbols are handled.

---

## 23. Practical Modeling Advice

### 23.1 Prefer Robustness Over Complexity

A simple model that works consistently across years is better than a complex model with one amazing backtest period.

### 23.2 Predict Ranges, Not Certainty

Markets are noisy. Use:

1. Prediction intervals.
2. Probabilities.
3. Risk flags.
4. Confidence scores.
5. Scenario analysis.

### 23.3 Evaluate By Decision Quality

A model is useful if it improves decisions after costs.

Useful questions:

1. Do top-ranked stocks outperform bottom-ranked stocks?
2. Does higher predicted probability map to higher realized win rate?
3. Does the model avoid severe drawdowns?
4. Does the model still work after slippage?
5. Does the model work in multiple market regimes?

### 23.4 Keep A Prediction Journal

Store predictions daily. Later calculate:

1. Forecast error by horizon.
2. Hit rate by confidence bucket.
3. Calibration by probability bucket.
4. Realized return by predicted return decile.
5. Worst prediction failures.

---

## 24. Risk Controls

### 24.1 Model Risk Flags

Flag predictions when:

1. Data is stale.
2. Recent missing bars exist.
3. Feature values are outside training range.
4. Current volatility is extremely high.
5. Liquidity is low.
6. Model ensemble disagrees strongly.
7. Prediction interval is wider than expected return.
8. Recent calibration has deteriorated.

### 24.2 Portfolio Risk Rules

Minimum rules:

1. Do not allocate more than 5 percent to one stock.
2. Avoid stocks below minimum liquidity.
3. Avoid position sizes above a small percent of average daily volume.
4. Stop using a model if live performance violates predefined limits.
5. Keep a cash buffer.
6. Use realistic transaction costs.

### 24.3 Kill Switches

Stop trading or stop recommending new signals if:

1. Data provider fails.
2. Latest prices are stale.
3. Market volatility exceeds a defined threshold.
4. Model file or feature version is missing.
5. Prediction distribution changes dramatically.
6. Realized performance falls below a maximum drawdown threshold.

---

## 25. Example First Milestone

Build the first version around daily data only.

### 25.1 Universe

Start with:

```text
AAPL, MSFT, NVDA, AMZN, GOOGL, META, JPM, UNH, XOM, AVGO
```

### 25.2 Features

Use:

```text
ret_1d_lag1
ret_5d_lag1
ret_20d_lag1
ret_60d_lag1
volatility_20d_lag1
volatility_60d_lag1
sma_50_ratio_lag1
sma_200_ratio_lag1
volume_z_20d_lag1
ret_minus_spy_20d_lag1
beta_spy_60d_lag1
drawdown_252d_lag1
```

### 25.3 Targets

Use:

```text
future_return_20d
direction_20d
rank_20d
```

### 25.4 Models

Train:

1. Historical mean baseline.
2. Momentum baseline.
3. Ridge regression.
4. Random forest.
5. Gradient boosting.

### 25.5 Backtest

Strategy:

```text
Every 20 trading days:
  Rank stocks by predicted future_return_20d.
  Buy top 3 stocks.
  Equal weight.
  Use 5 bps transaction cost.
  Compare to SPY buy-and-hold.
```

### 25.6 First Report

Generate:

1. Ranking table.
2. Backtest equity curve.
3. Metrics table.
4. Prediction versus realized scatter plot.
5. Feature importance chart.
6. Model calibration chart.

---

## 26. Common Failure Modes

| Failure | Symptom | Fix |
|---|---|---|
| Lookahead bias | Unrealistically high accuracy | Strict time splits and feature lags |
| Survivorship bias | Backtest beats market too easily | Historical universe and delisted names |
| Overfitting | Great validation, poor live results | Simpler models, fewer features, walk-forward tests |
| Ignoring costs | High turnover strategy looks profitable | Add spread, slippage, commissions |
| Bad adjusted prices | Fake huge returns | Validate splits and dividends |
| Weak probability calibration | 70 percent predictions win 52 percent | Calibrate probabilities |
| Regime dependence | Works only in bull markets | Evaluate by regime |
| Too many features | Model learns noise | Feature selection and regularization |
| Too little data | Unstable model | Use simpler models and longer history |
| Bad benchmark | Alpha is misleading | Choose appropriate benchmark and sector controls |

---

## 27. Reference Links

These are useful official or primary documentation links for implementation details:

1. SEC EDGAR API documentation: https://www.sec.gov/edgar/sec-api-documentation
2. SEC public data API host: https://data.sec.gov/
3. Nasdaq Data Link documentation: https://docs.data.nasdaq.com/
4. Polygon.io REST API quickstart: https://polygon.io/docs/rest/quickstart
5. Polygon.io stocks aggregates documentation: https://polygon.io/docs/rest/stocks/aggregates
6. scikit-learn `TimeSeriesSplit`: https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.TimeSeriesSplit.html
7. Alpaca Trading API documentation: https://docs.alpaca.markets/us/docs/trading-api
8. Alpaca orders documentation: https://docs.alpaca.markets/us/docs/orders-at-alpaca
9. Interactive Brokers TWS API documentation: https://www.interactivebrokers.com/campus/ibkr-api-page/trader-workstation-api/
10. Interactive Brokers order types documentation: https://www.interactivebrokers.com/campus/ibkr-api-page/order-types/
11. SEC auto-trading investor publication: https://www.sec.gov/about/reports-publications/investorpubsautotradinghtm
12. FINRA intraday margin requirements overview: https://www.finra.org/investors/insights/intraday-margin-requirements
13. FINRA frequent intraday trading overview: https://www.finra.org/investors/insights/frequent-intraday-trading
14. SEC investor bulletin on order types: https://www.investor.gov/introduction-investing/general-resources/news-alerts/alerts-bulletins/investor-bulletins-14
15. SEC investor bulletin on stop, stop-limit, and trailing stop orders: https://www.investor.gov/introduction-investing/general-resources/news-alerts/alerts-bulletins-15
16. FINRA trading halts due to extraordinary market volatility: https://www.finra.org/rules-guidance/rulebooks/finra-rules/6121
17. Investor.gov stock market circuit breakers: https://www.investor.gov/introduction-investing/investing-basics/glossary/stock-market-circuit-breakers
18. SEC Regulation SHO overview: https://www.sec.gov/investor/pubs/regsho.htm
19. FINRA margin account topic page: https://www.finra.org/rules-guidance/key-topics/margin-accounts

When adding a data provider, re-check its current license terms, limits, endpoint paths, and pricing before implementation.

---

## 28. Recommended Build Order Checklist

- [ ] Create project structure.
- [ ] Add config and environment loading.
- [ ] Implement provider interface.
- [ ] Implement CSV provider for tests.
- [ ] Implement one real OHLCV provider.
- [ ] Save raw data snapshots.
- [ ] Normalize daily prices.
- [ ] Add data quality checks.
- [ ] Store clean data in DuckDB and Parquet.
- [ ] Implement return, volatility, drawdown, beta, and Sharpe metrics.
- [ ] Generate single-symbol report.
- [ ] Build lagged feature pipeline.
- [ ] Build future return and direction targets.
- [ ] Implement walk-forward validation.
- [ ] Train baseline models.
- [ ] Train first ML models.
- [ ] Save model artifacts and metrics.
- [ ] Generate predictions with confidence and intervals.
- [ ] Store predictions.
- [ ] Build prediction audit report.
- [ ] Convert predictions into trade setups.
- [ ] Add day-trade, overnight, 5-day swing, and 20-day swing styles.
- [ ] Add market trend gate for swing setups.
- [ ] Add comprehensive pre-trade gates and store every gate result.
- [ ] Add no-trade output and rejection reasons.
- [ ] Add risk gate and position sizing.
- [ ] Add alert-only bot cycle.
- [ ] Add paper broker and trading journal.
- [ ] Add broker reconciliation checks.
- [ ] Build backtest engine.
- [ ] Add transaction costs and slippage.
- [ ] Compare strategy to benchmark.
- [ ] Build ranking report.
- [ ] Build professional broker-style dashboard command center.
- [ ] Add watchlist, chart workspace, trade ticket, portfolio risk, open orders, and bot journal views.
- [ ] Add monitoring and drift checks.
- [ ] Document assumptions and limitations.

---

## 29. Definition Of Done

The program is not "done" when it produces predictions. It is done when it can prove the predictions were generated honestly.

Minimum definition of done:

1. All features are point-in-time safe.
2. All models are evaluated with time-based validation.
3. All backtests include transaction costs.
4. Every prediction is stored before its outcome is known.
5. Reports show uncertainty and risk.
6. The system warns when data or model quality is poor.
7. Results are compared to simple baselines and benchmarks.
8. The user can reproduce a prediction from raw data, feature version, and model version.
9. Trade setups include entry, stop, target, size, risk, and expiration.
10. Live order execution is impossible unless explicit bot settings and risk gates allow it.
11. Every approved or rejected trade setup stores gate results and an explanation.
12. The bot can return `NO_TRADE` when risk, data, market regime, or execution quality is not good enough.

If you build toward that standard, the analyzer will be much more useful than a black-box stock picker.
