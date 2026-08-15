const MQTT_BROKER = 'wss://broker.hivemq.com:8884/mqtt';
const CLIENT_ID = 'WebDashboard-' + Math.random().toString(16).substr(2, 8);

const TOPICS = {
    status: 'study/optimizer/status',
    temperature: 'study/optimizer/temperature',
    humidity: 'study/optimizer/humidity',
    light: 'study/optimizer/light',
    comfort: 'study/optimizer/comfort',
    pomodoro: 'study/optimizer/pomodoro',
    weather: 'study/optimizer/weather',
    control: 'study/optimizer/control'
};

let mqttClient = null;
let sensorData = {
    temperature: null,
    humidity: null,
    light: null,
    comfort: 50,
    ledBrightness: 0,
    pomodoroCount: 0,
    studyMode: true,
    pomodoroRemaining: 0,
    pomodoroEnabled: true,
    tempOptimal: false,
    humidityOptimal: false,
    lightOptimal: false,
    overallOptimal: false
};

let localTimerInterval = null;
let notifications = [];
const MAX_NOTIFICATIONS = 10;

document.addEventListener('DOMContentLoaded', function() {
    console.log('Smart Study Environment Optimizer Dashboard Loading...');
    initializeMQTT();
    setupEventListeners();
    updateLastUpdateTime();
    setInterval(updateLastUpdateTime, 1000);
    startLocalTimer();
});

function startLocalTimer() {
    if (localTimerInterval) clearInterval(localTimerInterval);
    localTimerInterval = setInterval(function() {
        if (sensorData.pomodoroEnabled && sensorData.pomodoroRemaining > 0) {
            sensorData.pomodoroRemaining--;
            updateTimerDisplay();
        }
    }, 1000);
}

function updateTimerDisplay() {
    const pomodoroTimer = document.getElementById('pomodoro-timer');
    if (pomodoroTimer) {
        const minutes = Math.floor(sensorData.pomodoroRemaining / 60);
        const seconds = sensorData.pomodoroRemaining % 60;
        pomodoroTimer.textContent = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    }
}

function initializeMQTT() {
    console.log('Connecting to MQTT broker:', MQTT_BROKER);
    
    try {
        mqttClient = mqtt.connect(MQTT_BROKER, {
            clientId: CLIENT_ID,
            clean: true,
            connectTimeout: 4000,
            reconnectPeriod: 5000
        });

        mqttClient.on('connect', function() {
            console.log('MQTT Connected!');
            updateConnectionStatus(true);
            
            Object.values(TOPICS).forEach(topic => {
                mqttClient.subscribe(topic, function(err) {
                    if (!err) {
                        console.log('Subscribed to:', topic);
                    } else {
                        console.error('Subscription error:', err);
                    }
                });
            });
            
            addNotification('System connected to MQTT broker', 'success');
        });

        mqttClient.on('message', function(topic, message) {
            handleMQTTMessage(topic, message.toString());
        });

        mqttClient.on('error', function(error) {
            console.error('MQTT Error:', error);
            updateConnectionStatus(false);
        });

        mqttClient.on('offline', function() {
            console.log('MQTT Offline');
            updateConnectionStatus(false);
        });

        mqttClient.on('reconnect', function() {
            console.log('MQTT Reconnecting...');
        });

    } catch (error) {
        console.error('MQTT Connection Error:', error);
        updateConnectionStatus(false);
    }
}

function handleMQTTMessage(topic, message) {
    console.log('Received:', topic, message);
    
    try {
        if (topic === TOPICS.status) {
            const data = JSON.parse(message);
            updateSensorData(data);
        } else if (topic === TOPICS.pomodoro) {
            const data = JSON.parse(message);
            handlePomodoroEvent(data);
        } else if (topic === TOPICS.weather) {
            const data = JSON.parse(message);
            updateWeatherData(data);
        } else if (topic === TOPICS.temperature) {
            sensorData.temperature = parseFloat(message);
            updateTemperatureDisplay();
        } else if (topic === TOPICS.humidity) {
            sensorData.humidity = parseFloat(message);
            updateHumidityDisplay();
        } else if (topic === TOPICS.light) {
            sensorData.light = parseInt(message);
            updateLightDisplay();
        } else if (topic === TOPICS.comfort) {
            sensorData.comfort = parseInt(message);
            updateComfortDisplay();
        }
    } catch (error) {
        console.error('Error parsing message:', error);
    }
}

function updateSensorData(data) {
    if (data.temperature !== undefined) sensorData.temperature = data.temperature;
    if (data.humidity !== undefined) sensorData.humidity = data.humidity;
    if (data.light !== undefined) sensorData.light = data.light;
    if (data.comfort !== undefined) sensorData.comfort = data.comfort;
    if (data.led_brightness !== undefined) sensorData.ledBrightness = data.led_brightness;
    if (data.pomodoro_count !== undefined) sensorData.pomodoroCount = data.pomodoro_count;
    if (data.study_mode !== undefined) sensorData.studyMode = data.study_mode;
    if (data.pomodoro_remaining !== undefined) sensorData.pomodoroRemaining = data.pomodoro_remaining;
    if (data.pomodoro_enabled !== undefined) sensorData.pomodoroEnabled = data.pomodoro_enabled;
    
    updateTemperatureDisplay();
    updateHumidityDisplay();
    updateLightDisplay();
    updateComfortDisplay();
    updateLEDDisplay();
    updatePomodoroDisplay();
    updateOverallStatus();
}

function updateTemperatureDisplay() {
    const tempValue = document.getElementById('temperature-value');
    const tempStatus = document.getElementById('temp-status');
    
    if (sensorData.temperature !== null) {
        tempValue.textContent = sensorData.temperature.toFixed(1);
        
        const isOptimal = sensorData.temperature >= 20 && sensorData.temperature <= 24;
        updateStatusIndicator(tempStatus, isOptimal, sensorData.temperature);
        
        if (isOptimal) {
            tempStatus.innerHTML = '<i class="fas fa-check-circle"></i> Optimal';
            tempStatus.className = 'status-indicator optimal';
        } else if (sensorData.temperature < 20) {
            tempStatus.innerHTML = '<i class="fas fa-exclamation-triangle"></i> Too Cold';
            tempStatus.className = 'status-indicator warning';
        } else {
            tempStatus.innerHTML = '<i class="fas fa-exclamation-triangle"></i> Too Hot';
            tempStatus.className = 'status-indicator danger';
        }
    }
}

function updateHumidityDisplay() {
    const humidityValue = document.getElementById('humidity-value');
    const humidityStatus = document.getElementById('humidity-status');
    
    if (sensorData.humidity !== null) {
        humidityValue.textContent = sensorData.humidity.toFixed(0);
        
        const isOptimal = sensorData.humidity >= 40 && sensorData.humidity <= 60;
        
        if (isOptimal) {
            humidityStatus.innerHTML = '<i class="fas fa-check-circle"></i> Optimal';
            humidityStatus.className = 'status-indicator optimal';
        } else if (sensorData.humidity < 40) {
            humidityStatus.innerHTML = '<i class="fas fa-exclamation-triangle"></i> Too Dry';
            humidityStatus.className = 'status-indicator warning';
        } else {
            humidityStatus.innerHTML = '<i class="fas fa-exclamation-triangle"></i> Too Humid';
            humidityStatus.className = 'status-indicator danger';
        }
    }
}

function updateLightDisplay() {
    const lightValue = document.getElementById('light-value');
    const lightStatus = document.getElementById('light-status');
    
    if (sensorData.light !== null) {
        lightValue.textContent = sensorData.light;
        
        const isOptimal = sensorData.light >= 40 && sensorData.light <= 70;
        
        if (isOptimal) {
            lightStatus.innerHTML = '<i class="fas fa-check-circle"></i> Optimal';
            lightStatus.className = 'status-indicator optimal';
        } else if (sensorData.light < 40) {
            lightStatus.innerHTML = '<i class="fas fa-exclamation-triangle"></i> Too Dark';
            lightStatus.className = 'status-indicator warning';
        } else {
            lightStatus.innerHTML = '<i class="fas fa-exclamation-triangle"></i> Too Bright';
            lightStatus.className = 'status-indicator danger';
        }
    }
}

function updateLEDDisplay() {
    const ledValue = document.getElementById('led-value');
    const ledSlider = document.getElementById('led-slider');
    
    if (sensorData.ledBrightness !== null && sensorData.ledBrightness !== undefined) {
        const percentage = Math.round((sensorData.ledBrightness / 255) * 100);
        ledValue.textContent = percentage;
        ledSlider.value = sensorData.ledBrightness;
    }
}

function updateComfortDisplay() {
    const comfortValue = document.getElementById('comfort-value');
    const comfortLevel = document.getElementById('comfort-level');
    
    if (sensorData.comfort !== null) {
        comfortValue.textContent = sensorData.comfort;
        comfortLevel.style.width = sensorData.comfort + '%';
    }
}

function updatePomodoroDisplay() {
    const pomodoroMode = document.getElementById('pomodoro-mode');
    const sessionCount = document.getElementById('session-count');
    
    if (sensorData.studyMode !== null) {
        if (sensorData.studyMode) {
            pomodoroMode.innerHTML = '<i class="fas fa-book"></i> Study Mode';
            pomodoroMode.className = 'mode-badge study-mode';
        } else {
            pomodoroMode.innerHTML = '<i class="fas fa-coffee"></i> Break Time';
            pomodoroMode.className = 'mode-badge break-mode';
        }
    }
    
    if (sensorData.pomodoroCount !== null) {
        sessionCount.textContent = sensorData.pomodoroCount;
    }
    
    updateTimerDisplay();
}

function updateOverallStatus() {
    const statusIcon = document.querySelector('.status-icon');
    const statusTitle = document.querySelector('.overall-status h3');
    const statusMessage = document.getElementById('status-message');
    
    const tempOk = sensorData.temperature >= 20 && sensorData.temperature <= 24;
    const humidityOk = sensorData.humidity >= 40 && sensorData.humidity <= 60;
    const lightOk = sensorData.light >= 40 && sensorData.light <= 70;
    
    const allOptimal = tempOk && humidityOk && lightOk;
    const someOptimal = tempOk || humidityOk || lightOk;
    
    if (allOptimal) {
        statusIcon.innerHTML = '<i class="fas fa-check-circle"></i>';
        statusIcon.className = 'status-icon optimal';
        statusTitle.textContent = 'Perfect Study Environment!';
        statusMessage.textContent = 'All conditions are optimal for studying. Great job!';
    } else if (someOptimal) {
        statusIcon.innerHTML = '<i class="fas fa-exclamation-circle"></i>';
        statusIcon.className = 'status-icon warning';
        statusTitle.textContent = 'Good Study Environment';
        
        let issues = [];
        if (!tempOk) issues.push('temperature');
        if (!humidityOk) issues.push('humidity');
        if (!lightOk) issues.push('light');
        
        statusMessage.textContent = `Consider adjusting: ${issues.join(', ')}`;
    } else {
        statusIcon.innerHTML = '<i class="fas fa-times-circle"></i>';
        statusIcon.className = 'status-icon danger';
        statusTitle.textContent = 'Needs Improvement';
        statusMessage.textContent = 'Multiple conditions need adjustment. Check individual sensor readings.';
    }
}

function handlePomodoroEvent(data) {
    console.log('Pomodoro Event:', data);
    
    if (data.event === 'break_time') {
        addNotification(`Break Time! You've completed session #${data.session}. Take a 5-minute break!`, 'pomodoro');
        showAlert(data.message);
    } else if (data.event === 'study_time') {
        addNotification(`Back to studying! Session #${data.session} begins now.`, 'pomodoro');
        showAlert(data.message);
    }
}

function updateWeatherData(data) {
    document.getElementById('outside-temp').textContent = data.outside_temp ? data.outside_temp.toFixed(1) : '--';
    document.getElementById('outside-humidity').textContent = data.outside_humidity ? data.outside_humidity : '--';
    document.getElementById('weather-condition').textContent = data.weather || '--';
    
    const recommendation = document.getElementById('weather-recommendation');
    if (data.recommendation) {
        recommendation.textContent = data.recommendation;
    }
}

function setLED() {
    const ledValue = document.getElementById('led-slider').value;
    
    const command = {
        led: parseInt(ledValue)
    };
    
    publishMQTT(TOPICS.control, JSON.stringify(command));
    addNotification(`LED brightness set to ${Math.round((ledValue/255)*100)}%`, 'success');
}

function togglePomodoro() {
    const isEnabled = document.getElementById('pomodoro-toggle').checked;
    
    const command = {
        pomodoro: isEnabled
    };
    
    publishMQTT(TOPICS.control, JSON.stringify(command));
    addNotification(isEnabled ? 'Pomodoro timer enabled' : 'Pomodoro timer disabled', 'success');
}

function resetPomodoro() {
    const command = {
        reset_pomodoro: true
    };
    
    publishMQTT(TOPICS.control, JSON.stringify(command));
    addNotification('Pomodoro timer reset', 'success');
}

function publishMQTT(topic, message) {
    if (mqttClient && mqttClient.connected) {
        mqttClient.publish(topic, message);
        console.log('Published:', topic, message);
    } else {
        console.error('MQTT not connected');
        showAlert('Cannot send command - MQTT not connected');
    }
}

function addNotification(message, type = 'info') {
    const notification = {
        message: message,
        time: new Date().toLocaleTimeString(),
        type: type
    };
    
    notifications.unshift(notification);
    
    if (notifications.length > MAX_NOTIFICATIONS) {
        notifications.pop();
    }
    
    renderNotifications();
}

function renderNotifications() {
    const notificationsList = document.getElementById('notifications-list');
    
    if (notifications.length === 0) {
        notificationsList.innerHTML = '<p class="no-notifications">No notifications yet</p>';
        return;
    }
    
    notificationsList.innerHTML = notifications.map(notif => `
        <div class="notification-item ${notif.type}">
            <div>
                <div>${notif.message}</div>
                <div class="notification-time">${notif.time}</div>
            </div>
        </div>
    `).join('');
}

function clearNotifications() {
    notifications = [];
    renderNotifications();
}

function showAlert(message) {
    const alertBanner = document.getElementById('alert-banner');
    const alertMessage = document.getElementById('alert-message');
    
    alertMessage.textContent = message;
    alertBanner.classList.remove('hidden');
    
    setTimeout(() => {
        closeAlert();
    }, 5000);
}

function closeAlert() {
    document.getElementById('alert-banner').classList.add('hidden');
}

function updateConnectionStatus(connected) {
    const statusBadge = document.getElementById('mqtt-status');
    
    if (connected) {
        statusBadge.innerHTML = '<i class="fas fa-circle"></i> MQTT Connected';
        statusBadge.className = 'status-badge connected';
    } else {
        statusBadge.innerHTML = '<i class="fas fa-circle"></i> MQTT Disconnected';
        statusBadge.className = 'status-badge disconnected';
    }
}

function updateLastUpdateTime() {
    const lastUpdate = document.getElementById('last-update');
    const now = new Date();
    lastUpdate.textContent = now.toLocaleTimeString();
}

function setupEventListeners() {
    const ledSlider = document.getElementById('led-slider');
    ledSlider.addEventListener('input', function() {
        const percentage = Math.round((this.value / 255) * 100);
        document.getElementById('led-value').textContent = percentage;
    });
    
    document.addEventListener('keydown', function(e) {
        if (e.key === 'r' || e.key === 'R') {
            if (!e.target.matches('input, textarea')) {
                resetPomodoro();
            }
        }
        
        if (e.key === 'p' || e.key === 'P') {
            if (!e.target.matches('input, textarea')) {
                const toggle = document.getElementById('pomodoro-toggle');
                toggle.checked = !toggle.checked;
                togglePomodoro();
            }
        }
    });
}

function updateStatusIndicator(element, isOptimal, value) {
    if (isOptimal) {
        element.className = 'status-indicator optimal';
    } else {
        element.className = 'status-indicator warning';
    }
}

window.debugMQTT = function() {
    console.log('MQTT Client:', mqttClient);
    console.log('Connected:', mqttClient ? mqttClient.connected : false);
    console.log('Sensor Data:', sensorData);
    console.log('Notifications:', notifications);
};

console.log('Dashboard JavaScript Loaded');
console.log('Press F12 and type debugMQTT() for debug information');
