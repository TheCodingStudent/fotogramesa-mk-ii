// CNC SHIELD PINS
const int stepXPin = 2;
const int stepYPin = 3;
const int stepZPin = 4;
const int dirXPin = 5;
const int dirYPin = 6;
const int dirZPin = 7;
const int enablePin = 8;

// POSITION COORDINATES
float posX = 0;
float posY = 0;
float posZ = 0;

// MOTOR SETTINGS
const int stepsPerRev = 2 * 200;
const int pulseWidthMicros = 100;
const int millisBetweenSteps = 1000;

void turnAxis(char axis, float revs){
  // SET SELECTED STEP AND DIRECTION PIN
  int stepPin, dirPin;
  switch(axis){
    case 'x':
      stepPin = stepXPin;
      dirPin = dirXPin;
      posX += revs;
      break;
    case 'y':
      stepPin = stepYPin;
      dirPin = dirYPin;
      posY += revs;
      break;
    case 'z':
      stepPin = stepZPin;
      dirPin = dirZPin;
      posZ += revs;
      break;
  }

  // CHANGE DIRECTION IF NEEDED
  if (revs < 0) digitalWrite(dirPin, HIGH);
  else digitalWrite(dirPin, LOW);
  revs = abs(revs);
  
  // ITERATE FOR THE NECESSARY STEPS
  for (int i = 0; i < int(stepsPerRev * revs); i++){
    digitalWrite(stepPin, HIGH);
    delayMicroseconds(pulseWidthMicros);
    digitalWrite(stepPin, LOW);
    delayMicroseconds(millisBetweenSteps);
  }

  // SEND A FINAL MESSAGE SO PYTHON CAN EXIT ITS LOOP
  Serial.println("finish");
}

void returnToOrigin(){
  turnAxis('x', -posX);
  turnAxis('y', -posY);
  turnAxis('z', -posZ);
}

void setup() {
  // Start serial Comunnication
  Serial.begin(9600);

  // Set timeout to 10ms for string reading
  Serial.setTimeout(10);

  // SET OUTPUT PINS
  pinMode(stepXPin, OUTPUT);
  pinMode(stepYPin, OUTPUT);
  pinMode(stepZPin, OUTPUT);
  pinMode(dirXPin, OUTPUT);
  pinMode(dirYPin, OUTPUT);
  pinMode(dirZPin, OUTPUT);
  pinMode(enablePin, OUTPUT);

  // SET ENABLE PIN TO LOW (THIS PIN IS INVERTED)
  digitalWrite(enablePin, LOW);
}

void loop() {
  if (Serial.available()) {
    // READ THE MESSAGE UNTIL A LINE BREAK IS FOUND
    String message = Serial.readStringUntil('\n');
    message.trim();  // REMOVE LEADING AND TRAILING WHITESPACE

    // CHECK IF THE MESSAGE IS THE SPECIAL COMMAND "RETURN"
    if (message.equalsIgnoreCase("return")) {
      returnToOrigin();  // CALL FUNCTION TO MOVE BACK TO ORIGIN
      return;            // EXIT LOOP TO AVOID FURTHER PROCESSING
    }

    // VERIFY THAT THE MESSAGE HAS THE FORMAT "{AXIS} {DISTANCE}"
    int spaceIndex = message.indexOf(' ');
    if (spaceIndex == -1) return;  // INVALID MESSAGE, IGNORE IT

    // GET AXIS CHARACTER AND DISTANCE VALUE (IN MILLIMETERS)
    char axis = message.charAt(0);
    float distance = message.substring(spaceIndex + 1).toFloat();

    // CONVERT MILLIMETERS TO STEPPER MOTOR MOVEMENT AND EXECUTE
    turnAxis(axis, distance);
  }
}
