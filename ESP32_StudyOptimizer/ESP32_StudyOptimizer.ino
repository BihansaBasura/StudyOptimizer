#include <WiFi.h>
#include <PubSubClient.h>
#include <DHT.h>
#include <LiquidCrystal.h>
#include <ArduinoJson.h>
#include <HTTPClient.h>

#define DHT_PIN 4
#define LDR_PIN 34
#define POT_PIN 35
#define LED_PIN 5
#define BUZZER_PIN 18
#define LCD_RS 19
#define LCD_EN 21
#define LCD_D4 14
#define LCD_D5 27
#define LCD_D6 26
#define LCD_D7 25
#define DHT_TYPE DHT11

const char* ssid = "YOUR_WIFI_SSID";
const char* password = "YOUR_WIFI_PASSWORD";
const char* mqtt_server = "broker.hivemq.com";
const int mqtt_port = 1883;

const char* topic_temp = "study/optimizer/temperature";
const char* topic_humidity = "study/optimizer/humidity";
const char* topic_light = "study/optimizer/light";
const char* topic_comfort = "study/optimizer/comfort";
const char* topic_status = "study/optimizer/status";
const char* topic_pomodoro = "study/optimizer/pomodoro";
const char* topic_control = "study/optimizer/control";

const char* weather_api_key = "YOUR_OPENWEATHERMAP_API_KEY";
const char* weather_city = "YOUR_CITY";
const char* weather_country = "YOUR_COUNTRY";

DHT dht(DHT_PIN, DHT_TYPE);
LiquidCrystal lcd(LCD_RS, LCD_EN, LCD_D4, LCD_D5, LCD_D6, LCD_D7);
WiFiClient espClient;
PubSubClient mqtt(espClient);

float temperature = 0.0;
float humidity = 0.0;
int lightLevel = 0;
int comfortLevel = 50;
int ledBrightness = 0;

unsigned long pomodoroStartTime = 0;
const unsigned long pomodoroInterval = 10000;
const unsigned long breakInterval = 5000;
bool inStudyMode = true;
bool pomodoroEnabled = true;
int pomodoroCount = 0;

unsigned long lastSensorUpdate = 0;
const long sensorInterval = 500;

unsigned long lastMqttPublish = 0;
const long mqttInterval = 500;

unsigned long lastWeatherUpdate = 0;
const long weatherInterval = 30000;

unsigned long lastLcdUpdate = 0;
const long lcdInterval = 3000;
int lcdDisplayMode = 0;

void setup() {
  Serial.begin(115200);
  
  pinMode(LED_PIN, OUTPUT);
  pinMode(BUZZER_PIN, OUTPUT);
  pinMode(LDR_PIN, INPUT);
  pinMode(POT_PIN, INPUT);
  
  dht.begin();
  
  lcd.begin(16, 2);
  lcd.setCursor(0, 0);
  lcd.print("Study Optimizer");
  lcd.setCursor(0, 1);
  lcd.print("Initializing...");
  
  connectWiFi();
  
  mqtt.setBufferSize(1024);
  mqtt.setServer(mqtt_server, mqtt_port);
  mqtt.setCallback(mqttCallback);
  connectMQTT();
  
  pomodoroStartTime = millis();
  
  beep(2, 100);
  
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Ready to Study!");
  delay(2000);
}

void loop() {
  if (!mqtt.connected()) {
    connectMQTT();
  }
  mqtt.loop();
  
  if (millis() - lastSensorUpdate >= sensorInterval) {
    lastSensorUpdate = millis();
    readSensors();
    adjustLED();
  }
  
  if (millis() - lastMqttPublish >= mqttInterval) {
    lastMqttPublish = millis();
    publishData();
  }
  
  if (millis() - lastLcdUpdate >= lcdInterval) {
    lastLcdUpdate = millis();
    updateLCD();
  }
  
  if (pomodoroEnabled) {
    checkPomodoroTimer();
  }
  
  if (millis() - lastWeatherUpdate >= weatherInterval) {
    lastWeatherUpdate = millis();
    getWeatherData();
  }
}

void connectWiFi() {
  Serial.print("Connecting to WiFi");
  WiFi.begin(ssid, password);
  
  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 20) {
    delay(500);
    Serial.print(".");
    attempts++;
  }
  
  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\nWiFi Connected!");
    Serial.print("IP Address: ");
    Serial.println(WiFi.localIP());
    
    lcd.clear();
    lcd.setCursor(0, 0);
    lcd.print("WiFi Connected");
    lcd.setCursor(0, 1);
    lcd.print(WiFi.localIP());
    delay(2000);
  } else {
    Serial.println("\nWiFi Connection Failed!");
    lcd.clear();
    lcd.setCursor(0, 0);
    lcd.print("WiFi Failed!");
  }
}

void connectMQTT() {
  while (!mqtt.connected()) {
    Serial.print("Connecting to MQTT...");
    String clientId = "ESP32StudyOptimizer-" + String(random(0xffff), HEX);
    
    if (mqtt.connect(clientId.c_str())) {
      Serial.println("Connected!");
      mqtt.subscribe(topic_control);
      
      StaticJsonDocument<200> doc;
      doc["status"] = "connected";
      doc["device"] = "ESP32 Study Optimizer";
      doc["ip"] = WiFi.localIP().toString();
      
      char buffer[200];
      serializeJson(doc, buffer);
      mqtt.publish(topic_status, buffer);
      
    } else {
      Serial.print("Failed, rc=");
      Serial.print(mqtt.state());
      Serial.println(" Retrying in 5 seconds...");
      delay(5000);
    }
  }
}

void mqttCallback(char* topic, byte* payload, unsigned int length) {
  String message = "";
  for (int i = 0; i < length; i++) {
    message += (char)payload[i];
  }
  
  Serial.print("Message received [");
  Serial.print(topic);
  Serial.print("]: ");
  Serial.println(message);
  
  StaticJsonDocument<200> doc;
  DeserializationError error = deserializeJson(doc, message);
  
  if (!error) {
    if (doc.containsKey("pomodoro")) {
      pomodoroEnabled = doc["pomodoro"];
      Serial.println(pomodoroEnabled ? "Pomodoro Enabled" : "Pomodoro Disabled");
    }
    
    if (doc.containsKey("led")) {
      int ledValue = doc["led"];
      analogWrite(LED_PIN, ledValue);
      Serial.print("LED set to: ");
      Serial.println(ledValue);
    }
    
    if (doc.containsKey("reset_pomodoro")) {
      if (doc["reset_pomodoro"] == true) {
        pomodoroStartTime = millis();
        pomodoroCount = 0;
        inStudyMode = true;
        Serial.println("Pomodoro Timer Reset");
      }
    }
  }
}

void readSensors() {
  float tempReading = dht.readTemperature();
  float humReading = dht.readHumidity();
  
  if (!isnan(tempReading) && !isnan(humReading)) {
    temperature = tempReading;
    humidity = humReading;
  }
  
  int ldrRaw = analogRead(LDR_PIN);
  lightLevel = map(ldrRaw, 0, 4095, 0, 100);
  
  int potRaw = analogRead(POT_PIN);
  comfortLevel = map(potRaw, 200, 4095, 0, 100);
  if(comfortLevel < 0) comfortLevel = 0;
}

void adjustLED() {
  int targetBrightness;
  
  targetBrightness = map(comfortLevel, 0, 100, 0, 255);

  ledBrightness = targetBrightness;
  analogWrite(LED_PIN, ledBrightness);
}

void publishData() {
  StaticJsonDocument<512> doc;
  
  doc["temperature"] = temperature;
  doc["humidity"] = humidity;
  doc["light"] = lightLevel;
  doc["comfort"] = comfortLevel;
  doc["led_brightness"] = ledBrightness;
  doc["pomodoro_count"] = pomodoroCount;
  doc["study_mode"] = inStudyMode;
  doc["pomodoro_enabled"] = pomodoroEnabled;
  
  unsigned long elapsed = millis() - pomodoroStartTime;
  unsigned long remaining;
  if (inStudyMode) {
    remaining = (elapsed < pomodoroInterval) ? (pomodoroInterval - elapsed) / 1000 : 0;
  } else {
    remaining = (elapsed < breakInterval) ? (breakInterval - elapsed) / 1000 : 0;
  }
  doc["pomodoro_remaining"] = remaining;
  
  bool tempOptimal = (temperature >= 20 && temperature <= 24);
  bool humidityOptimal = (humidity >= 40 && humidity <= 60);
  bool lightOptimal = (lightLevel >= 40 && lightLevel <= 70);
  
  doc["temp_optimal"] = tempOptimal;
  doc["humidity_optimal"] = humidityOptimal;
  doc["light_optimal"] = lightOptimal;
  doc["overall_optimal"] = (tempOptimal && humidityOptimal && lightOptimal);
  
  char buffer[512];
  serializeJson(doc, buffer);
  
  mqtt.publish(topic_status, buffer);
  
  mqtt.publish(topic_temp, String(temperature).c_str());
  mqtt.publish(topic_humidity, String(humidity).c_str());
  mqtt.publish(topic_light, String(lightLevel).c_str());
  mqtt.publish(topic_comfort, String(comfortLevel).c_str());
}

void updateLCD() {
  lcd.clear();
  
  switch (lcdDisplayMode) {
    case 0:
      lcd.setCursor(0, 0);
      lcd.print("Temp: ");
      lcd.print(temperature, 1);
      lcd.print((char)223);
      lcd.print("C");
      
      lcd.setCursor(0, 1);
      lcd.print("Humid: ");
      lcd.print(humidity, 0);
      lcd.print("%");
      break;
      
    case 1:
      lcd.setCursor(0, 0);
      lcd.print("Light: ");
      lcd.print(lightLevel);
      lcd.print("%");
      
      lcd.setCursor(0, 1);
      lcd.print("LED: ");
      lcd.print(map(ledBrightness, 0, 255, 0, 100));
      lcd.print("%");
      break;
      
    case 2:
      lcd.setCursor(0, 0);
      if (inStudyMode) {
        unsigned long elapsed = millis() - pomodoroStartTime;
        unsigned long remaining = (pomodoroInterval - elapsed) / 1000;
        lcd.print("Study: ");
        lcd.print(remaining / 60);
        lcd.print("m ");
        lcd.print(remaining % 60);
        lcd.print("s");
      } else {
        unsigned long elapsed = millis() - pomodoroStartTime;
        unsigned long remaining = (breakInterval - elapsed) / 1000;
        lcd.print("Break: ");
        lcd.print(remaining / 60);
        lcd.print("m ");
        lcd.print(remaining % 60);
        lcd.print("s");
      }
      
      lcd.setCursor(0, 1);
      lcd.print("Sessions: ");
      lcd.print(pomodoroCount);
      break;
      
    case 3:
      lcd.setCursor(0, 0);
      lcd.print("Comfort: ");
      lcd.print(comfortLevel);
      lcd.print("%");
      
      lcd.setCursor(0, 1);
      bool optimal = (temperature >= 20 && temperature <= 24) &&
                     (humidity >= 40 && humidity <= 60) &&
                     (lightLevel >= 40 && lightLevel <= 70);
      if (optimal) {
        lcd.print("Status: OPTIMAL");
      } else {
        lcd.print("Status: ADJUST");
      }
      break;
  }
  
  lcdDisplayMode = (lcdDisplayMode + 1) % 4;
}

void checkPomodoroTimer() {
  unsigned long elapsed = millis() - pomodoroStartTime;
  
  if (inStudyMode) {
    if (elapsed >= pomodoroInterval) {
      inStudyMode = false;
      pomodoroCount++;
      pomodoroStartTime = millis();
      
      lcd.clear();
      lcd.setCursor(0, 0);
      lcd.print("BREAK TIME!");
      lcd.setCursor(0, 1);
      lcd.print("Session #");
      lcd.print(pomodoroCount);
      
      beep(3, 200);
      
      StaticJsonDocument<200> doc;
      doc["event"] = "break_time";
      doc["session"] = pomodoroCount;
      doc["message"] = "Time for a 5-minute break!";
      
      char buffer[200];
      serializeJson(doc, buffer);
      mqtt.publish(topic_pomodoro, buffer);
    }
  } else {
    if (elapsed >= breakInterval) {
      inStudyMode = true;
      pomodoroStartTime = millis();
      
      lcd.clear();
      lcd.setCursor(0, 0);
      lcd.print("Back to Study!");
      lcd.setCursor(0, 1);
      lcd.print("Focus Mode ON");
      
      beep(2, 300);
      
      StaticJsonDocument<200> doc;
      doc["event"] = "study_time";
      doc["session"] = pomodoroCount + 1;
      doc["message"] = "Break over - time to focus!";
      
      char buffer[200];
      serializeJson(doc, buffer);
      mqtt.publish(topic_pomodoro, buffer);
    }
  }
}

void getWeatherData() {
  if (WiFi.status() == WL_CONNECTED) {
    HTTPClient http;
    
    String url = "http://api.openweathermap.org/data/2.5/weather?q=" + 
                 String(weather_city) + "," + String(weather_country) + 
                 "&appid=" + String(weather_api_key) + "&units=metric";
    
    http.begin(url);
    int httpCode = http.GET();
    
    if (httpCode > 0) {
      String payload = http.getString();
      
      StaticJsonDocument<1024> doc;
      DeserializationError error = deserializeJson(doc, payload);
      
      if (!error) {
        float outsideTemp = doc["main"]["temp"];
        int outsideHumidity = doc["main"]["humidity"];
        String weather = doc["weather"][0]["main"];
        
        StaticJsonDocument<300> weatherDoc;
        weatherDoc["outside_temp"] = outsideTemp;
        weatherDoc["outside_humidity"] = outsideHumidity;
        weatherDoc["weather"] = weather;
        
        bool goodStudyConditions = (outsideTemp >= 18 && outsideTemp <= 28) &&
                                   (weather != "Rain") && (weather != "Storm");
        
        weatherDoc["good_study_conditions"] = goodStudyConditions;
        
        if (goodStudyConditions) {
          weatherDoc["recommendation"] = "Great weather for studying with open windows!";
        } else {
          weatherDoc["recommendation"] = "Indoor studying recommended today.";
        }
        
        char buffer[300];
        serializeJson(weatherDoc, buffer);
        mqtt.publish("study/optimizer/weather", buffer);
        
        Serial.println("Weather data updated");
      }
    }
    
    http.end();
  }
}

void beep(int times, int duration) {
  for (int i = 0; i < times; i++) {
    digitalWrite(BUZZER_PIN, HIGH);
    delay(duration);
    digitalWrite(BUZZER_PIN, LOW);
    if (i < times - 1) {
      delay(duration);
    }
  }
}
