import requests
import sys
import json
from datetime import datetime

class ForexAPITester:
    def __init__(self, base_url="https://trade-compass-77.preview.emergentagent.com/api"):
        self.base_url = base_url
        self.tests_run = 0
        self.tests_passed = 0
        self.test_results = []

    def log_test(self, name, success, details=""):
        """Log test result"""
        self.tests_run += 1
        if success:
            self.tests_passed += 1
            print(f"✅ {name} - PASSED")
        else:
            print(f"❌ {name} - FAILED: {details}")
        
        self.test_results.append({
            "test": name,
            "success": success,
            "details": details,
            "timestamp": datetime.now().isoformat()
        })

    def test_api_root(self):
        """Test API root endpoint"""
        try:
            response = requests.get(f"{self.base_url}/", timeout=10)
            success = response.status_code == 200
            details = f"Status: {response.status_code}"
            if success:
                data = response.json()
                details += f", Response: {data}"
            self.log_test("API Root", success, details)
            return success
        except Exception as e:
            self.log_test("API Root", False, str(e))
            return False

    def test_forex_pairs(self):
        """Test forex pairs endpoint"""
        try:
            response = requests.get(f"{self.base_url}/forex/pairs", timeout=10)
            success = response.status_code == 200
            details = f"Status: {response.status_code}"
            if success:
                data = response.json()
                expected_pairs = ["EUR/USD", "GBP/USD", "USD/JPY"]
                found_pairs = [pair["symbol"] for pair in data]
                success = all(pair in found_pairs for pair in expected_pairs)
                details += f", Found pairs: {found_pairs}"
            self.log_test("Forex Pairs", success, details)
            return success
        except Exception as e:
            self.log_test("Forex Pairs", False, str(e))
            return False

    def test_forex_rate(self, from_currency="EUR", to_currency="USD"):
        """Test forex rate endpoint"""
        try:
            response = requests.get(f"{self.base_url}/forex/rate/{from_currency}/{to_currency}", timeout=15)
            success = response.status_code == 200
            details = f"Status: {response.status_code}"
            if success:
                data = response.json()
                required_fields = ["symbol", "from_currency", "to_currency", "exchange_rate", "bid_price", "ask_price"]
                missing_fields = [field for field in required_fields if field not in data]
                success = len(missing_fields) == 0
                details += f", Symbol: {data.get('symbol')}, Rate: {data.get('exchange_rate')}"
                if missing_fields:
                    details += f", Missing fields: {missing_fields}"
            self.log_test(f"Forex Rate {from_currency}/{to_currency}", success, details)
            return success, response.json() if success else {}
        except Exception as e:
            self.log_test(f"Forex Rate {from_currency}/{to_currency}", False, str(e))
            return False, {}

    def test_historical_data(self, from_currency="EUR", to_currency="USD"):
        """Test historical data endpoint"""
        try:
            response = requests.get(f"{self.base_url}/forex/historical/{from_currency}/{to_currency}", timeout=15)
            success = response.status_code == 200
            details = f"Status: {response.status_code}"
            if success:
                data = response.json()
                success = "data" in data and len(data["data"]) > 0
                details += f", Data points: {len(data.get('data', []))}"
                if success and len(data["data"]) > 0:
                    sample = data["data"][0]
                    required_fields = ["date", "open", "high", "low", "close"]
                    missing_fields = [field for field in required_fields if field not in sample]
                    success = len(missing_fields) == 0
                    if missing_fields:
                        details += f", Missing fields in data: {missing_fields}"
            self.log_test(f"Historical Data {from_currency}/{to_currency}", success, details)
            return success
        except Exception as e:
            self.log_test(f"Historical Data {from_currency}/{to_currency}", False, str(e))
            return False

    def test_technical_indicators(self, from_currency="EUR", to_currency="USD"):
        """Test technical indicators endpoint"""
        try:
            response = requests.get(f"{self.base_url}/forex/indicators/{from_currency}/{to_currency}", timeout=20)
            success = response.status_code == 200
            details = f"Status: {response.status_code}"
            if success:
                data = response.json()
                required_fields = ["symbol", "rsi", "macd", "sma_20", "sma_50", "signal"]
                present_fields = [field for field in required_fields if field in data and data[field] is not None]
                details += f", Present indicators: {present_fields}, Signal: {data.get('signal')}"
                success = len(present_fields) >= 3  # At least 3 indicators should be present
            self.log_test(f"Technical Indicators {from_currency}/{to_currency}", success, details)
            return success, response.json() if success else {}
        except Exception as e:
            self.log_test(f"Technical Indicators {from_currency}/{to_currency}", False, str(e))
            return False, {}

    def test_create_alert(self, symbol="EUR/USD", condition="above", target_price=1.1000):
        """Test creating a price alert"""
        try:
            payload = {
                "symbol": symbol,
                "condition": condition,
                "target_price": target_price
            }
            response = requests.post(f"{self.base_url}/alerts", json=payload, timeout=10)
            success = response.status_code == 200
            details = f"Status: {response.status_code}"
            alert_id = None
            if success:
                data = response.json()
                alert_id = data.get("id")
                details += f", Alert ID: {alert_id}"
            self.log_test("Create Alert", success, details)
            return success, alert_id
        except Exception as e:
            self.log_test("Create Alert", False, str(e))
            return False, None

    def test_get_alerts(self):
        """Test getting all alerts"""
        try:
            response = requests.get(f"{self.base_url}/alerts", timeout=10)
            success = response.status_code == 200
            details = f"Status: {response.status_code}"
            if success:
                data = response.json()
                details += f", Alert count: {len(data)}"
            self.log_test("Get Alerts", success, details)
            return success, response.json() if success else []
        except Exception as e:
            self.log_test("Get Alerts", False, str(e))
            return False, []

    def test_toggle_alert(self, alert_id):
        """Test toggling alert status"""
        if not alert_id:
            self.log_test("Toggle Alert", False, "No alert ID provided")
            return False
        
        try:
            response = requests.put(f"{self.base_url}/alerts/{alert_id}/toggle", timeout=10)
            success = response.status_code == 200
            details = f"Status: {response.status_code}"
            if success:
                data = response.json()
                details += f", New status: {data.get('is_active')}"
            self.log_test("Toggle Alert", success, details)
            return success
        except Exception as e:
            self.log_test("Toggle Alert", False, str(e))
            return False

    def test_delete_alert(self, alert_id):
        """Test deleting an alert"""
        if not alert_id:
            self.log_test("Delete Alert", False, "No alert ID provided")
            return False
        
        try:
            response = requests.delete(f"{self.base_url}/alerts/{alert_id}", timeout=10)
            success = response.status_code == 200
            details = f"Status: {response.status_code}"
            self.log_test("Delete Alert", success, details)
            return success
        except Exception as e:
            self.log_test("Delete Alert", False, str(e))
            return False

    def test_check_alerts(self):
        """Test checking alerts against current prices"""
        try:
            response = requests.post(f"{self.base_url}/alerts/check", timeout=15)
            success = response.status_code == 200
            details = f"Status: {response.status_code}"
            if success:
                data = response.json()
                triggered_count = len(data.get("triggered_alerts", []))
                details += f", Triggered alerts: {triggered_count}"
            self.log_test("Check Alerts", success, details)
            return success
        except Exception as e:
            self.log_test("Check Alerts", False, str(e))
            return False

    def test_take_profit_stop_loss(self, from_currency="EUR", to_currency="USD"):
        """Test Take Profit/Stop Loss endpoint"""
        try:
            response = requests.get(f"{self.base_url}/forex/tpsl/{from_currency}/{to_currency}", timeout=20)
            success = response.status_code == 200
            details = f"Status: {response.status_code}"
            if success:
                data = response.json()
                required_fields = [
                    "symbol", "current_price", "signal",
                    "buy_entry", "buy_stop_loss", "buy_take_profit_1", "buy_take_profit_2", "buy_take_profit_3",
                    "buy_risk_reward_1", "buy_risk_reward_2", "buy_risk_reward_3",
                    "sell_entry", "sell_stop_loss", "sell_take_profit_1", "sell_take_profit_2", "sell_take_profit_3",
                    "sell_risk_reward_1", "sell_risk_reward_2", "sell_risk_reward_3",
                    "support_1", "support_2", "resistance_1", "resistance_2"
                ]
                present_fields = [field for field in required_fields if field in data and data[field] is not None]
                missing_fields = [field for field in required_fields if field not in data or data[field] is None]
                details += f", Present fields: {len(present_fields)}/{len(required_fields)}"
                details += f", Signal: {data.get('signal')}, Current Price: {data.get('current_price')}"
                if missing_fields:
                    details += f", Missing: {missing_fields[:5]}"  # Show first 5 missing fields
                success = len(present_fields) >= len(required_fields) * 0.8  # At least 80% of fields should be present
            self.log_test(f"TP/SL Levels {from_currency}/{to_currency}", success, details)
            return success, response.json() if success else {}
        except Exception as e:
            self.log_test(f"TP/SL Levels {from_currency}/{to_currency}", False, str(e))
            return False, {}

    def test_calculate_position(self, from_currency="EUR", to_currency="USD"):
        """Test position calculator endpoint"""
        try:
            payload = {
                "entry_price": 1.08500,
                "position_type": "buy",
                "risk_percent": 1.0,
                "account_balance": 10000.0
            }
            response = requests.post(
                f"{self.base_url}/forex/calculate-position?from_currency={from_currency}&to_currency={to_currency}",
                json=payload,
                timeout=20
            )
            success = response.status_code == 200
            details = f"Status: {response.status_code}"
            if success:
                data = response.json()
                required_fields = [
                    "entry_price", "position_type", "stop_loss",
                    "take_profit_1", "take_profit_2", "take_profit_3",
                    "risk_pips", "reward_1_pips", "reward_2_pips", "reward_3_pips",
                    "risk_reward_1", "risk_reward_2", "risk_reward_3",
                    "suggested_lot_size", "risk_amount"
                ]
                present_fields = [field for field in required_fields if field in data and data[field] is not None]
                missing_fields = [field for field in required_fields if field not in data or data[field] is None]
                details += f", Present fields: {len(present_fields)}/{len(required_fields)}"
                details += f", Position: {data.get('position_type')}, Lot Size: {data.get('suggested_lot_size')}"
                if missing_fields:
                    details += f", Missing: {missing_fields[:3]}"  # Show first 3 missing fields
                success = len(present_fields) >= len(required_fields) * 0.8  # At least 80% of fields should be present
            self.log_test(f"Calculate Position {from_currency}/{to_currency}", success, details)
            return success, response.json() if success else {}
        except Exception as e:
            self.log_test(f"Calculate Position {from_currency}/{to_currency}", False, str(e))
            return False, {}

    def test_calculate_position_sell(self, from_currency="EUR", to_currency="USD"):
        """Test position calculator endpoint with SELL position"""
        try:
            payload = {
                "entry_price": 1.08500,
                "position_type": "sell",
                "risk_percent": 2.0,
                "account_balance": 5000.0
            }
            response = requests.post(
                f"{self.base_url}/forex/calculate-position?from_currency={from_currency}&to_currency={to_currency}",
                json=payload,
                timeout=20
            )
            success = response.status_code == 200
            details = f"Status: {response.status_code}"
            if success:
                data = response.json()
                success = data.get("position_type") == "sell" and data.get("suggested_lot_size") is not None
                details += f", Position: {data.get('position_type')}, Lot Size: {data.get('suggested_lot_size')}"
            self.log_test(f"Calculate Position SELL {from_currency}/{to_currency}", success, details)
            return success
        except Exception as e:
            self.log_test(f"Calculate Position SELL {from_currency}/{to_currency}", False, str(e))
            return False

    def test_fundamental_analysis(self, from_currency="EUR", to_currency="USD"):
        """Test fundamental analysis endpoint"""
        try:
            response = requests.get(f"{self.base_url}/fundamental/analysis/{from_currency}/{to_currency}", timeout=15)
            success = response.status_code == 200
            details = f"Status: {response.status_code}"
            if success:
                data = response.json()
                required_fields = [
                    "symbol", "base_currency", "quote_currency", 
                    "base_strength", "quote_strength", "fundamental_bias", 
                    "confidence", "strength_differential", "factors"
                ]
                present_fields = [field for field in required_fields if field in data and data[field] is not None]
                missing_fields = [field for field in required_fields if field not in data or data[field] is None]
                details += f", Present fields: {len(present_fields)}/{len(required_fields)}"
                details += f", Bias: {data.get('fundamental_bias')}, Confidence: {data.get('confidence')}%"
                details += f", Base Strength: {data.get('base_strength')}, Quote Strength: {data.get('quote_strength')}"
                if missing_fields:
                    details += f", Missing: {missing_fields[:3]}"
                success = len(present_fields) >= len(required_fields) * 0.8  # At least 80% of fields should be present
                # Check if bias is valid
                valid_bias = data.get('fundamental_bias') in ['BUY', 'SELL', 'NEUTRAL', 'STRONG_BUY', 'STRONG_SELL']
                success = success and valid_bias
                if not valid_bias:
                    details += f", Invalid bias: {data.get('fundamental_bias')}"
            self.log_test(f"Fundamental Analysis {from_currency}/{to_currency}", success, details)
            return success, response.json() if success else {}
        except Exception as e:
            self.log_test(f"Fundamental Analysis {from_currency}/{to_currency}", False, str(e))
            return False, {}

    def test_economic_indicators(self, currency="USD"):
        """Test economic indicators endpoint"""
        try:
            response = requests.get(f"{self.base_url}/fundamental/indicators/{currency}", timeout=10)
            success = response.status_code == 200
            details = f"Status: {response.status_code}"
            if success:
                data = response.json()
                success = isinstance(data, list) and len(data) > 0
                if success:
                    # Check first indicator structure
                    indicator = data[0]
                    required_fields = ["key", "name", "currency", "value", "previous", "change", "impact", "trend"]
                    present_fields = [field for field in required_fields if field in indicator]
                    missing_fields = [field for field in required_fields if field not in indicator]
                    details += f", Indicators count: {len(data)}"
                    details += f", Sample indicator: {indicator.get('name')}"
                    details += f", Value: {indicator.get('value')}, Impact: {indicator.get('impact')}"
                    if missing_fields:
                        details += f", Missing fields: {missing_fields}"
                    success = len(present_fields) >= len(required_fields) * 0.8
                else:
                    details += ", No indicators returned"
            self.log_test(f"Economic Indicators {currency}", success, details)
            return success, response.json() if success else []
        except Exception as e:
            self.log_test(f"Economic Indicators {currency}", False, str(e))
            return False, []

    def test_economic_calendar(self):
        """Test economic calendar endpoint"""
        try:
            response = requests.get(f"{self.base_url}/fundamental/calendar", timeout=10)
            success = response.status_code == 200
            details = f"Status: {response.status_code}"
            if success:
                data = response.json()
                success = isinstance(data, list) and len(data) > 0
                if success:
                    # Check first event structure
                    event = data[0]
                    required_fields = ["id", "title", "country", "currency", "date", "time", "impact"]
                    present_fields = [field for field in required_fields if field in event]
                    missing_fields = [field for field in required_fields if field not in event]
                    details += f", Events count: {len(data)}"
                    details += f", Sample event: {event.get('title')}"
                    details += f", Currency: {event.get('currency')}, Impact: {event.get('impact')}"
                    if missing_fields:
                        details += f", Missing fields: {missing_fields}"
                    success = len(present_fields) >= len(required_fields) * 0.8
                else:
                    details += ", No events returned"
            self.log_test("Economic Calendar", success, details)
            return success, response.json() if success else []
        except Exception as e:
            self.log_test("Economic Calendar", False, str(e))
            return False, []

    def test_currency_strength(self, currency="USD"):
        """Test currency strength endpoint"""
        try:
            response = requests.get(f"{self.base_url}/fundamental/strength/{currency}", timeout=10)
            success = response.status_code == 200
            details = f"Status: {response.status_code}"
            if success:
                data = response.json()
                required_fields = ["currency", "strength", "trend", "factors"]
                present_fields = [field for field in required_fields if field in data]
                missing_fields = [field for field in required_fields if field not in data]
                details += f", Currency: {data.get('currency')}"
                details += f", Strength: {data.get('strength')}, Trend: {data.get('trend')}"
                details += f", Factors count: {len(data.get('factors', []))}"
                if missing_fields:
                    details += f", Missing fields: {missing_fields}"
                success = len(present_fields) >= len(required_fields) * 0.8
                # Validate strength is between 0-100
                strength = data.get('strength', 0)
                if not (0 <= strength <= 100):
                    success = False
                    details += f", Invalid strength value: {strength}"
            self.log_test(f"Currency Strength {currency}", success, details)
            return success, response.json() if success else {}
        except Exception as e:
            self.log_test(f"Currency Strength {currency}", False, str(e))
            return False, {}

    def run_comprehensive_test(self):
        """Run all tests in sequence"""
        print("🚀 Starting Forex Trading API Tests...")
        print(f"Testing against: {self.base_url}")
        print("=" * 60)

        # Basic API tests
        self.test_api_root()
        self.test_forex_pairs()

        # Test all major currency pairs
        pairs = [("EUR", "USD"), ("GBP", "USD"), ("USD", "JPY")]
        for from_curr, to_curr in pairs:
            self.test_forex_rate(from_curr, to_curr)
            self.test_historical_data(from_curr, to_curr)
            self.test_technical_indicators(from_curr, to_curr)

        # Test alerts functionality
        success, alert_id = self.test_create_alert()
        self.test_get_alerts()
        
        if alert_id:
            self.test_toggle_alert(alert_id)
            self.test_delete_alert(alert_id)
        
        self.test_check_alerts()

        # Test Take Profit/Stop Loss functionality
        print("\n🎯 Testing Take Profit/Stop Loss Features...")
        for from_curr, to_curr in pairs:
            self.test_take_profit_stop_loss(from_curr, to_curr)
            self.test_calculate_position(from_curr, to_curr)
        
        # Test SELL position calculation
        self.test_calculate_position_sell("EUR", "USD")

        # Test Fundamental Analysis functionality
        print("\n🌍 Testing Fundamental Analysis Features...")
        currencies = ["USD", "EUR", "GBP", "JPY"]
        
        # Test economic indicators for each currency
        for currency in currencies:
            self.test_economic_indicators(currency)
            self.test_currency_strength(currency)
        
        # Test economic calendar
        self.test_economic_calendar()
        
        # Test fundamental analysis for currency pairs
        for from_curr, to_curr in pairs:
            self.test_fundamental_analysis(from_curr, to_curr)

        # Print summary
        print("=" * 60)
        print(f"📊 Test Summary: {self.tests_passed}/{self.tests_run} tests passed")
        success_rate = (self.tests_passed / self.tests_run * 100) if self.tests_run > 0 else 0
        print(f"📈 Success Rate: {success_rate:.1f}%")
        
        if self.tests_passed == self.tests_run:
            print("🎉 All tests passed!")
            return 0
        else:
            print("⚠️  Some tests failed. Check the details above.")
            return 1

def main():
    tester = ForexAPITester()
    return tester.run_comprehensive_test()

if __name__ == "__main__":
    sys.exit(main())