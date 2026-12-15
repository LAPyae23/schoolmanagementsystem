"""
Train and compare the student risk models for the capstone.

Input
  features.csv  - exported from the app: Risk Prediction page -> "Export features (CSV)"
  labels.csv    - student_id,at_risk   (1 = failed the final test or dropped out, 0 = passed)
                  Until the school has real outcomes, a public dataset such as OULAD can be
                  mapped to the same 9 features instead.

Output
  - accuracy / precision / recall / F1 / ROC-AUC for Logistic Regression, Random Forest, XGBoost
    (5-fold stratified cross validation, SMOTE inside each fold)
  - ../src/lib/ml/model.json  with the logistic regression weights the web app uses

Usage
  pip install -r requirements.txt
  python train.py features.csv labels.csv
"""

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from imblearn.over_sampling import SMOTE
from imblearn.pipeline import Pipeline
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedKFold, cross_validate
from sklearn.preprocessing import StandardScaler
from xgboost import XGBClassifier

FEATURES = [
    "attendanceRate",
    "lateRate",
    "recentAbsences",
    "homeworkRate",
    "lateSubmissionRate",
    "avgHomeworkScore",
    "avgTestScore",
    "scoreTrend",
    "paymentRatio",
]


def main(features_csv: str, labels_csv: str) -> None:
    df = pd.read_csv(features_csv).merge(pd.read_csv(labels_csv), on="student_id")
    X, y = df[FEATURES].to_numpy(dtype=float), df["at_risk"].to_numpy(dtype=int)
    print(f"{len(df)} students, {y.sum()} at risk ({y.mean():.0%})")

    k = min(5, int(np.bincount(y).min()))
    cv = StratifiedKFold(n_splits=max(2, k), shuffle=True, random_state=42)
    smote_k = max(1, min(5, int(np.bincount(y).min()) - 1))
    models = {
        "Logistic Regression": LogisticRegression(max_iter=1000),
        "Random Forest": RandomForestClassifier(n_estimators=300, random_state=42),
        "XGBoost": XGBClassifier(n_estimators=300, max_depth=3, learning_rate=0.1, eval_metric="logloss"),
    }
    scoring = ["accuracy", "precision", "recall", "f1", "roc_auc"]
    rows = []
    for name, model in models.items():
        pipe = Pipeline([("scale", StandardScaler()), ("smote", SMOTE(k_neighbors=smote_k, random_state=42)), ("model", model)])
        res = cross_validate(pipe, X, y, cv=cv, scoring=scoring)
        rows.append({"model": name, **{m: res[f"test_{m}"].mean() for m in scoring}})
    print(pd.DataFrame(rows).round(3).to_string(index=False))

    # Export logistic regression for the web app (it runs in TypeScript, no Python server needed)
    scaler = StandardScaler().fit(X)
    lr = LogisticRegression(max_iter=1000, class_weight="balanced").fit(scaler.transform(X), y)
    out = {
        "version": f"lr-trained-{pd.Timestamp.now():%Y%m%d}",
        "note": f"Trained by ml/train.py on {len(df)} students.",
        "type": "logistic_regression",
        "bias": float(lr.intercept_[0]),
        "features": {
            f: {"mean": float(m), "std": float(s) or 1.0, "weight": float(w)}
            for f, m, s, w in zip(FEATURES, scaler.mean_, scaler.scale_, lr.coef_[0])
        },
        "thresholds": {"high": 0.6, "medium": 0.3},
    }
    target = Path(__file__).resolve().parent.parent / "src" / "lib" / "ml" / "model.json"
    target.write_text(json.dumps(out, indent=2))
    print(f"Saved weights to {target}")

    rf = RandomForestClassifier(n_estimators=300, random_state=42).fit(X, y)
    print("\nRandom Forest feature importance:")
    for f, v in sorted(zip(FEATURES, rf.feature_importances_), key=lambda t: -t[1]):
        print(f"  {f:20s} {v:.3f}")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        print(__doc__)
        sys.exit(1)
    main(sys.argv[1], sys.argv[2])
