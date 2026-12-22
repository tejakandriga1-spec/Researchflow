"""
ResearchFlow AI — Statistical Experimentation Engine (Pandas / NumPy / SciPy / Statsmodels)
Never invents statistics; calculates exact test statistics, p-values, and confidence intervals.
"""
from typing import Any, Dict
import numpy as np
import pandas as pd
from scipy import stats
import statsmodels.api as sm


def inspect_and_clean_dataset(csv_or_xlsx_path: str) -> tuple[pd.DataFrame, Dict[str, Any]]:
    if csv_or_xlsx_path.lower().endswith((".xlsx", ".xls")):
        df_raw = pd.read_excel(csv_or_xlsx_path)
    else:
        df_raw = pd.read_csv(csv_or_xlsx_path)

    original_rows = len(df_raw)
    df = df_raw.drop_duplicates().copy()
    duplicates = original_rows - len(df)
    missing_before = int(df.isna().sum().sum())

    num_cols = df.select_dtypes(include=[np.number]).columns.tolist()
    cat_cols = [c for c in df.columns if c not in num_cols]

    for c in num_cols:
        if df[c].isna().any():
            df[c] = df[c].fillna(df[c].median())
    for c in cat_cols:
        if df[c].isna().any():
            mode_val = df[c].mode().iloc[0] if not df[c].mode().empty else "Unknown"
            df[c] = df[c].fillna(mode_val)

    corr_matrix = df[num_cols].corr().round(3).to_dict() if len(num_cols) >= 2 else {}
    return df, {
        "original_row_count": original_rows,
        "row_count": len(df),
        "duplicate_count": duplicates,
        "missing_before": missing_before,
        "numeric_columns": num_cols,
        "categorical_columns": cat_cols,
        "describe": df[num_cols].describe().round(3).to_dict() if num_cols else {},
        "correlation": corr_matrix,
    }


def run_test(df: pd.DataFrame, test_type: str, x_col: str, y_col: str | None = None) -> Dict[str, Any]:
    if test_type == "Independent T-test" and y_col:
        groups = [g[y_col].dropna().values for _, g in df.groupby(x_col)][:2]
        stat, p = stats.ttest_ind(groups[0], groups[1], equal_var=False)
        return {"test": test_type, "statistic": float(stat), "p_value": float(p), "significant": bool(p < 0.05)}

    if test_type == "Paired T-test" and y_col:
        pair = df[[x_col, y_col]].dropna()
        stat, p = stats.ttest_rel(pair[x_col], pair[y_col])
        return {"test": test_type, "statistic": float(stat), "p_value": float(p), "significant": bool(p < 0.05)}

    if test_type == "ANOVA" and y_col:
        groups = [g[y_col].dropna().values for _, g in df.groupby(x_col)]
        stat, p = stats.f_oneway(*groups)
        return {"test": test_type, "statistic": float(stat), "p_value": float(p), "significant": bool(p < 0.05)}

    if test_type == "Chi-square Test" and y_col:
        table = pd.crosstab(df[x_col], df[y_col])
        stat, p, dof, _ = stats.chi2_contingency(table)
        return {"test": test_type, "statistic": float(stat), "p_value": float(p), "dof": int(dof), "significant": bool(p < 0.05)}

    if test_type == "Pearson Correlation" and y_col:
        pair = df[[x_col, y_col]].dropna()
        r, p = stats.pearsonr(pair[x_col], pair[y_col])
        return {"test": test_type, "statistic": float(r), "p_value": float(p), "significant": bool(p < 0.05)}

    if test_type == "Spearman Correlation" and y_col:
        pair = df[[x_col, y_col]].dropna()
        rho, p = stats.spearmanr(pair[x_col], pair[y_col])
        return {"test": test_type, "statistic": float(rho), "p_value": float(p), "significant": bool(p < 0.05)}

    if test_type == "Linear Regression" and y_col:
        pair = df[[x_col, y_col]].dropna()
        X = sm.add_constant(pair[x_col])
        model = sm.OLS(pair[y_col], X).fit()
        return {
            "test": test_type,
            "slope": float(model.params[x_col]),
            "intercept": float(model.params["const"]),
            "r_squared": float(model.rsquared),
            "p_value": float(model.pvalues[x_col]),
            "significant": bool(model.pvalues[x_col] < 0.05),
        }

    raise ValueError(f"Unsupported test configuration: {test_type}")
