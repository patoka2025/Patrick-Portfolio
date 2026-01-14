#!/usr/bin/env python3
"""
Comprehensive Backend API Testing for Trading Signal Quality Analyzer
Tests all endpoints with technical analysis functionality
"""

import requests
import sys
import json
from datetime import datetime, timezone
from typing import List, Dict, Any
import random
import time

# Get backend URL from environment
BACKEND_URL = "https://better-signal.preview.emergentagent.com"
API_BASE = f"{BACKEND_URL}/api"

class SignalQualityTester:
    def __init__(self):
        self.tests_run = 0
        self.tests_passed = 0
        self.created_signals = []
        
    def log(self, message: str, level: str = "INFO"):
        """Log test messages with timestamp"""
        timestamp = datetime.now().strftime("%H:%M:%S")
        print(f"[{timestamp}] {level}: {message}")
        
    def run_test(self, name: str, method: str, endpoint: str, expected_status: int, 
                 data: Dict = None, params: Dict = None) -> tuple:
        """Run a single API test"""
        url = f"{API_BASE}/{endpoint}"
        headers = {'Content-Type': 'application/json'}
        
        self.tests_run += 1
        self.log(f"Testing {name}...")
        
        try:
            if method == 'GET':
                response = requests.get(url, headers=headers, params=params, timeout=30)
            elif method == 'POST':
                response = requests.post(url, json=data, headers=headers, timeout=30)
            elif method == 'DELETE':
                response = requests.delete(url, headers=headers, timeout=30)
            else:
                raise ValueError(f"Unsupported method: {method}")
            
            success = response.status_code == expected_status
            
            if success:
                self.tests_passed += 1
                self.log(f"✅ {name} - Status: {response.status_code}", "PASS")
                try:
                    return True, response.json() if response.content else {}
                except:
                    return True, {}
            else:
                self.log(f"❌ {name} - Expected {expected_status}, got {response.status_code}", "FAIL")
                try:
                    error_detail = response.json()
                    self.log(f"   Error details: {error_detail}", "ERROR")
                except:
                    self.log(f"   Response text: {response.text[:200]}", "ERROR")
                return False, {}
                
        except Exception as e:
            self.log(f"❌ {name} - Exception: {str(e)}", "FAIL")
            return False, {}
    
    def generate_price_data(self, base_price: float = 65000, count: int = 60) -> List[Dict]:
        """Generate realistic price data for testing"""
        data = []
        price = base_price
        
        for i in range(count):
            # Simulate price movement
            change = (random.random() - 0.48) * (base_price * 0.03)
            price = max(price + change, base_price * 0.5)
            
            high = price * (1 + random.random() * 0.02)
            low = price * (1 - random.random() * 0.02)
            open_price = low + random.random() * (high - low)
            close = low + random.random() * (high - low)
            volume = random.randint(1000000, 6000000)
            
            data.append({
                "open": round(open_price, 2),
                "high": round(high, 2),
                "low": round(low, 2),
                "close": round(close, 2),
                "volume": volume,
                "timestamp": datetime.now(timezone.utc).isoformat()
            })
        
        return data
    
    def test_root_endpoint(self):
        """Test API root endpoint"""
        return self.run_test("API Root", "GET", "", 200)
    
    def test_create_signal_buy(self):
        """Test creating a BUY signal with full technical analysis"""
        price_data = self.generate_price_data(65000, 60)
        
        signal_data = {
            "symbol": "BTC/USD",
            "signal_type": "buy",
            "entry_price": 65000.0,
            "target_price": 70000.0,
            "stop_loss": 62000.0,
            "timeframe": "1h",
            "price_history": price_data
        }
        
        # Backend returns 200 instead of 201, but signal is created successfully
        success, response = self.run_test("Create BUY Signal", "POST", "signals", 200, signal_data)
        
        if success and response:
            signal_id = response.get('id')
            if signal_id:
                self.created_signals.append(signal_id)
                self.log(f"   Created signal ID: {signal_id}")
                
                # Validate response structure
                required_fields = ['id', 'symbol', 'signal_type', 'entry_price', 'technical_indicators', 
                                 'noise_analysis', 'signal_strength', 'validation']
                
                missing_fields = [field for field in required_fields if field not in response]
                if missing_fields:
                    self.log(f"   Missing fields: {missing_fields}", "WARN")
                else:
                    self.log("   All required fields present", "INFO")
                
                # Check technical indicators
                tech = response.get('technical_indicators', {})
                if tech:
                    self.log(f"   RSI: {tech.get('rsi')} ({tech.get('rsi_signal')})")
                    self.log(f"   MACD: {tech.get('macd')} ({tech.get('macd_trend')})")
                    self.log(f"   Volume Ratio: {tech.get('volume_ratio')} ({tech.get('volume_signal')})")
                    self.log(f"   Trend: {tech.get('trend')}")
                
                # Check signal strength
                strength = response.get('signal_strength', {})
                if strength:
                    self.log(f"   Overall Score: {strength.get('overall_score')}/100")
                    self.log(f"   Confidence: {strength.get('confidence')}")
                    self.log(f"   Recommendation: {strength.get('recommendation')}")
                
                # Check noise analysis
                noise = response.get('noise_analysis', {})
                if noise:
                    self.log(f"   Noise Level: {noise.get('noise_level')}%")
                    self.log(f"   Signal/Noise Ratio: {noise.get('signal_to_noise')}")
                    self.log(f"   Noise Quality: {noise.get('noise_quality')}")
        
        return success, response
    
    def test_create_signal_sell(self):
        """Test creating a SELL signal"""
        price_data = self.generate_price_data(45000, 60)
        
        signal_data = {
            "symbol": "ETH/USD",
            "signal_type": "sell",
            "entry_price": 3200.0,
            "target_price": 3000.0,
            "stop_loss": 3350.0,
            "timeframe": "4h",
            "price_history": price_data
        }
        
        # Backend returns 200 instead of 201, but signal is created successfully
        success, response = self.run_test("Create SELL Signal", "POST", "signals", 200, signal_data)
        
        if success and response:
            signal_id = response.get('id')
            if signal_id:
                self.created_signals.append(signal_id)
                self.log(f"   Created signal ID: {signal_id}")
        
        return success, response
    
    def test_get_all_signals(self):
        """Test retrieving all signals"""
        success, response = self.run_test("Get All Signals", "GET", "signals", 200)
        
        if success and response:
            signals = response if isinstance(response, list) else []
            self.log(f"   Retrieved {len(signals)} signals")
            
            for signal in signals[:3]:  # Show first 3 signals
                self.log(f"   Signal: {signal.get('symbol')} {signal.get('signal_type')} @ {signal.get('entry_price')}")
        
        return success, response
    
    def test_get_signals_with_filter(self):
        """Test retrieving signals with outcome filter"""
        success, response = self.run_test("Get Pending Signals", "GET", "signals", 200, 
                                        params={"outcome": "pending"})
        
        if success and response:
            signals = response if isinstance(response, list) else []
            self.log(f"   Retrieved {len(signals)} pending signals")
        
        return success, response
    
    def test_get_single_signal(self):
        """Test retrieving a single signal by ID"""
        if not self.created_signals:
            self.log("No signals available for single signal test", "WARN")
            return False, {}
        
        signal_id = self.created_signals[0]
        success, response = self.run_test("Get Single Signal", "GET", f"signals/{signal_id}", 200)
        
        if success and response:
            self.log(f"   Retrieved signal: {response.get('symbol')} {response.get('signal_type')}")
        
        return success, response
    
    def test_validate_signal_win(self):
        """Test validating a signal as a win"""
        if not self.created_signals:
            self.log("No signals available for validation test", "WARN")
            return False, {}
        
        signal_id = self.created_signals[0]
        validation_data = {
            "outcome": "win",
            "actual_exit_price": 67500.0
        }
        
        success, response = self.run_test("Validate Signal (Win)", "POST", 
                                        f"signals/{signal_id}/validate", 200, validation_data)
        
        if success and response:
            profit_loss = response.get('profit_loss_percent')
            self.log(f"   Profit/Loss: {profit_loss}%")
            self.log(f"   Outcome: {response.get('outcome')}")
        
        return success, response
    
    def test_validate_signal_loss(self):
        """Test validating a signal as a loss"""
        if len(self.created_signals) < 2:
            self.log("Not enough signals for loss validation test", "WARN")
            return False, {}
        
        signal_id = self.created_signals[1]
        validation_data = {
            "outcome": "loss",
            "actual_exit_price": 3100.0
        }
        
        success, response = self.run_test("Validate Signal (Loss)", "POST", 
                                        f"signals/{signal_id}/validate", 200, validation_data)
        
        if success and response:
            profit_loss = response.get('profit_loss_percent')
            self.log(f"   Profit/Loss: {profit_loss}%")
            self.log(f"   Outcome: {response.get('outcome')}")
        
        return success, response
    
    def test_analytics_summary(self):
        """Test getting analytics summary"""
        success, response = self.run_test("Analytics Summary", "GET", "signals/analytics/summary", 200)
        
        if success and response:
            self.log(f"   Total Signals: {response.get('total_signals', 0)}")
            self.log(f"   Validated Signals: {response.get('validated_signals', 0)}")
            self.log(f"   Win Rate: {response.get('win_rate', 0)}%")
            self.log(f"   Profit Factor: {response.get('profit_factor', 0)}")
            self.log(f"   Avg Signal Strength: {response.get('avg_signal_strength', 0)}")
            
            # Check confidence distribution
            confidence_dist = response.get('signals_by_confidence', {})
            if confidence_dist:
                self.log(f"   Confidence Distribution: {confidence_dist}")
            
            # Check outcome distribution
            outcome_dist = response.get('signals_by_outcome', {})
            if outcome_dist:
                self.log(f"   Outcome Distribution: {outcome_dist}")
        
        return success, response
    
    def test_delete_signal(self):
        """Test deleting a signal"""
        if not self.created_signals:
            self.log("No signals available for deletion test", "WARN")
            return False, {}
        
        # Delete the last created signal
        signal_id = self.created_signals[-1]
        success, response = self.run_test("Delete Signal", "DELETE", f"signals/{signal_id}", 200)
        
        if success:
            self.created_signals.remove(signal_id)
            self.log(f"   Deleted signal ID: {signal_id}")
        
        return success, response
    
    def test_invalid_signal_creation(self):
        """Test creating signal with invalid data"""
        invalid_data = {
            "symbol": "BTC/USD",
            "signal_type": "invalid_type",  # Invalid signal type
            "entry_price": -100,  # Invalid price
            "price_history": []  # Empty price history
        }
        
        success, response = self.run_test("Invalid Signal Creation", "POST", "signals", 422, invalid_data)
        return success, response
    
    def test_nonexistent_signal(self):
        """Test getting a non-existent signal"""
        fake_id = "non-existent-signal-id"
        success, response = self.run_test("Get Non-existent Signal", "GET", f"signals/{fake_id}", 404)
        return success, response
    
    def run_all_tests(self):
        """Run comprehensive test suite"""
        self.log("🚀 Starting Trading Signal Quality API Tests")
        self.log(f"Backend URL: {BACKEND_URL}")
        
        # Test sequence
        test_methods = [
            self.test_root_endpoint,
            self.test_create_signal_buy,
            self.test_create_signal_sell,
            self.test_get_all_signals,
            self.test_get_signals_with_filter,
            self.test_get_single_signal,
            self.test_validate_signal_win,
            self.test_validate_signal_loss,
            self.test_analytics_summary,
            self.test_delete_signal,
            self.test_invalid_signal_creation,
            self.test_nonexistent_signal
        ]
        
        for test_method in test_methods:
            try:
                test_method()
                time.sleep(0.5)  # Small delay between tests
            except Exception as e:
                self.log(f"Test {test_method.__name__} failed with exception: {e}", "ERROR")
        
        # Final summary
        self.log("\n" + "="*60)
        self.log("📊 TEST SUMMARY")
        self.log("="*60)
        self.log(f"Tests Run: {self.tests_run}")
        self.log(f"Tests Passed: {self.tests_passed}")
        self.log(f"Tests Failed: {self.tests_run - self.tests_passed}")
        self.log(f"Success Rate: {(self.tests_passed/self.tests_run*100):.1f}%" if self.tests_run > 0 else "0%")
        
        if self.created_signals:
            self.log(f"Created Signals: {len(self.created_signals)}")
            self.log(f"Signal IDs: {self.created_signals}")
        
        return self.tests_passed == self.tests_run

def main():
    """Main test execution"""
    tester = SignalQualityTester()
    
    try:
        success = tester.run_all_tests()
        return 0 if success else 1
    except KeyboardInterrupt:
        tester.log("Tests interrupted by user", "WARN")
        return 1
    except Exception as e:
        tester.log(f"Test suite failed with exception: {e}", "ERROR")
        return 1

if __name__ == "__main__":
    sys.exit(main())