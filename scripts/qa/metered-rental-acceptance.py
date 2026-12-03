#!/usr/bin/env python3
"""Executable policy examples, NOT a production booking/payment implementation."""
import json
from datetime import datetime
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path


def statement(hourly_rate, elapsed_seconds, prepaid, voucher=None, *, unit=60, minimum=60):
    if min(hourly_rate, elapsed_seconds, prepaid, minimum) < 0 or unit <= 0:
        raise ValueError("Amounts/durations must be nonnegative and billing unit positive")
    billed = max(minimum, ((elapsed_seconds + unit - 1) // unit) * unit)
    gross = int((Decimal(hourly_rate) * billed / 3600).quantize(Decimal('1'), rounding=ROUND_HALF_UP))
    discount = 0
    if voucher and gross >= voucher['minimumSpend']:
        raw = (Decimal(gross) * voucher['value'] / 100 if voucher['kind'] == 'PERCENT'
               else Decimal(voucher['value']))
        discount = min(gross, voucher['maximumDiscount'], int(raw.quantize(Decimal('1'), rounding=ROUND_HALF_UP)))
    due = gross - discount
    return dict(billableSeconds=billed, grossAmount=gross, discountAmount=discount,
                amountDue=due, appliedPrepayment=min(prepaid, due),
                additionalDue=max(0, due-prepaid), refundDue=max(0, prepaid-due))


def main():
    voucher = {'kind': 'FIXED', 'value': 50000, 'minimumSpend': 200000, 'maximumDiscount': 50000}
    cases = [
        ('three_hours', dict(hourly_rate=100000, elapsed_seconds=10800, prepaid=400000),
         dict(billableSeconds=10800,grossAmount=300000,discountAmount=0,amountDue=300000,additionalDue=0,refundDue=100000)),
        ('three_hours_voucher', dict(hourly_rate=100000,elapsed_seconds=10800,prepaid=400000,voucher=voucher),
         dict(grossAmount=300000,discountAmount=50000,amountDue=250000,refundDue=150000)),
        ('three_and_half_hours_voucher', dict(hourly_rate=100000,elapsed_seconds=12600,prepaid=400000,voucher=voucher),
         dict(billableSeconds=12600,grossAmount=350000,discountAmount=50000,amountDue=300000,refundDue=100000)),
        ('immediate_stop_minimum', dict(hourly_rate=100000,elapsed_seconds=0,prepaid=400000,voucher=voucher),
         dict(billableSeconds=60,grossAmount=1667,discountAmount=0,amountDue=1667,refundDue=398333)),
        ('ninety_minutes',dict(hourly_rate=100000,elapsed_seconds=5400,prepaid=400000),dict(grossAmount=150000,refundDue=250000)),
        ('partial_minute',dict(hourly_rate=100000,elapsed_seconds=10801,prepaid=400000),dict(billableSeconds=10860,grossAmount=301667,refundDue=98333)),
        ('minimum_unit',dict(hourly_rate=100000,elapsed_seconds=1,prepaid=400000),dict(billableSeconds=60,grossAmount=1667,refundDue=398333)),
        ('minimum_not_met',dict(hourly_rate=100000,elapsed_seconds=3600,prepaid=400000,voucher=voucher),dict(discountAmount=0,amountDue=100000,refundDue=300000)),
        ('zero_net',dict(hourly_rate=100000,elapsed_seconds=3600,prepaid=400000,voucher={**voucher,'value':200000,'minimumSpend':0,'maximumDiscount':200000}),dict(discountAmount=100000,amountDue=0,refundDue=400000)),
        ('topup_shortfall',dict(hourly_rate=100000,elapsed_seconds=10800,prepaid=200000),dict(amountDue=300000,additionalDue=100000,refundDue=0)),
        ('percentage_cap',dict(hourly_rate=100000,elapsed_seconds=10800,prepaid=400000,voucher={'kind':'PERCENT','value':20,'minimumSpend':0,'maximumDiscount':50000}),dict(discountAmount=50000,amountDue=250000,refundDue=150000)),
        ('voucher_removed',dict(hourly_rate=100000,elapsed_seconds=10800,prepaid=400000,voucher=None),dict(discountAmount=0,amountDue=300000,refundDue=100000)),
        ('small_refund',dict(hourly_rate=100000,elapsed_seconds=60,prepaid=2000),dict(grossAmount=1667,refundDue=333)),
    ]
    passed=[]
    for name, inputs, expected in cases:
        result=statement(**inputs)
        assert all(result[k]==v for k,v in expected.items()),(name,result,expected)
        assert result['grossAmount']==result['discountAmount']+result['amountDue']
        assert inputs['prepaid']==result['appliedPrepayment']+result['refundDue']
        assert result['amountDue']==result['appliedPrepayment']+result['additionalDue']
        assert not(result['refundDue'] and result['additionalDue'])
        passed.append(dict(name=name,inputs=inputs,expected=expected,actual=result,result='PASS'))
    start=datetime.fromisoformat('2026-12-01T21:00:00+07:00')
    stop=datetime.fromisoformat('2026-12-02T00:00:00+07:00')
    assert int((stop-start).total_seconds())==10800
    for args in [(-1,1,1),(1,-1,1),(1,1,-1)]:
        try: statement(*args)
        except ValueError: continue
        raise AssertionError('negative input accepted')
    output={'boundary':'Research arithmetic/reference examples only. No DB, gateway, QR or production API exercised.',
            'rounding':'ceil to minute; final VND HALF_UP once; selected provisional policy',
            'cases':passed,'crossMidnight':'PASS','negativeInputs':'PASS',
            'smallRefundNote':'333 VND remains payable; provider minimum must not silently erase it.'}
    out=Path('docs/assets/metered-rental-2026-12-01');out.mkdir(parents=True,exist_ok=True)
    (out/'calculation-results.json').write_text(json.dumps(output,ensure_ascii=False,indent=2)+'\n')
    print(f'PASS: {len(cases)} arithmetic cases, money conservation, midnight and negative-input guards')


if __name__=='__main__': main()
