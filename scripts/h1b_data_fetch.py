import argparse
import io
import json
import os
from pathlib import Path

import pandas as pd
import requests

DEFAULT_CSV_URL = (
    'https://www.dol.gov/sites/dolgov/files/ETA/FLAG/Performance/Performance.csv'
)
OUTPUT_FILE = Path(__file__).resolve().parents[1] / 'output' / 'h1b_employer_summary.json'

COLUMN_CANDIDATES = {
    'employer_name': ['EMPLOYER_NAME', 'Employer Name', 'employer_name'],
    'case_status': ['CASE_STATUS', 'Case Status', 'case_status'],
    'pw_rate': ['PW_WAGE_RATE_OF_PAY_FROM', 'PW_WAGE_RATE_OF_PAY_TO', 'PREVAILING_WAGE', 'Prevailing Wage'],
    'wage_rate': ['WAGE_RATE_OF_PAY_FROM', 'WAGE_RATE_OF_PAY_TO', 'WAGE_RATE_OF_PAY', 'Wage Rate of Pay'],
}


def find_column(df, candidates):
    lowered = {col.strip().lower(): col for col in df.columns}
    for candidate in candidates:
        normalized = candidate.strip().lower()
        if normalized in lowered:
            return lowered[normalized]
    return None


def build_summary(df):
    employer_col = find_column(df, COLUMN_CANDIDATES['employer_name'])
    if not employer_col:
        raise ValueError('Could not locate employer name column in CSV.')

    status_col = find_column(df, COLUMN_CANDIDATES['case_status'])
    wage_col = find_column(df, COLUMN_CANDIDATES['wage_rate'])
    pw_col = find_column(df, COLUMN_CANDIDATES['pw_rate'])

    if not wage_col or not pw_col:
        raise ValueError('Could not locate wage or prevailing wage columns in CSV.')

    df = df.dropna(subset=[employer_col])
    if status_col:
        df['is_certified'] = df[status_col].astype(str).str.upper() == 'CERTIFIED'
    else:
        df['is_certified'] = True

    df[wage_col] = pd.to_numeric(df[wage_col], errors='coerce')
    df[pw_col] = pd.to_numeric(df[pw_col], errors='coerce')
    df['wage_difference'] = df[pw_col] - df[wage_col]

    grouped = (
        df.groupby(employer_col, dropna=False)
        .agg(
            total_certified=('is_certified', 'sum'),
            total_filings=(employer_col, 'count'),
            average_wage_difference=('wage_difference', 'mean'),
        )
        .reset_index()
    )

    grouped['average_wage_difference'] = grouped['average_wage_difference'].fillna(0).round(2)
    grouped = grouped.sort_values(['total_certified', 'total_filings'], ascending=False)

    return grouped.to_dict(orient='records')


def download_csv(url):
    response = requests.get(url, timeout=30)
    response.raise_for_status()
    return response.content.decode('utf-8', errors='replace')


def main():
    parser = argparse.ArgumentParser(
        description='Download DOL FLAG H-1B performance data, summarize by employer, and export JSON.'
    )
    parser.add_argument(
        '--url',
        default=os.getenv('H1B_CSV_URL', DEFAULT_CSV_URL),
        help='CSV source URL for DOL FLAG performance data.',
    )
    parser.add_argument(
        '--output',
        default=str(OUTPUT_FILE),
        help='Output JSON file path.',
    )
    args = parser.parse_args()

    print(f'Downloading H-1B dataset from: {args.url}')
    csv_text = download_csv(args.url)
    df = pd.read_csv(io.StringIO(csv_text), low_memory=False)

    print('Processing employer summary...')
    summary = build_summary(df)

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open('w', encoding='utf-8') as output_file:
        json.dump(summary, output_file, indent=2)

    print(f'Exported {len(summary)} employer records to {output_path}')


if __name__ == '__main__':
    main()
