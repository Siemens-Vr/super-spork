// Pilot outlines, not accredited qualifications. Fees and real teaching dates are configured separately.
export const trainingCourseCatalogue = [
  {
    slug: 'engineering-fundamentals',
    title: 'Engineering Fundamentals for Mechatronics',
    summary:
      'Build a foundation in units, electrical circuits, mechanical systems and engineering diagrams through guided, simulated exercises.',
    competencyCode: '3-COMP-1',
    careerTitle: 'Mechatronics Engineer',
    durationHours: 6,
    outcomes: [
      'Use engineering units and simple calculations correctly.',
      'Read basic electrical and mechanical diagrams.',
      'Explain how electrical and mechanical parts work together in a small system.',
    ],
    prerequisites: ['Basic arithmetic; no assessment or completed qualification required.'],
    equipment: ['Computer with internet access.', 'Calculator or spreadsheet software.'],
    modules: [
      {
        title: 'Engineering measurements',
        topics: ['SI units and conversions', 'Estimation and measurement errors'],
        activity: 'Create a measurement sheet and check unit conversions for a small mechanism.',
      },
      {
        title: 'Electrical foundations',
        topics: ['Voltage, current and resistance', 'Reading a basic circuit'],
        activity: 'Calculate current and compare it with a low-voltage circuit simulation.',
      },
      {
        title: 'Mechanical foundations',
        topics: ['Force, torque and motion', 'Gears and simple transmission systems'],
        activity: 'Explain the movement and torque requirements of a simple drive.',
      },
      {
        title: 'Connecting a system',
        topics: ['Block diagrams', 'Inputs, processing and outputs'],
        activity: 'Draw and explain the blocks of a simulated automated conveyor.',
      },
    ],
    practicalProject:
      'Produce an annotated system diagram and calculation sheet for a simulated conveyor, explaining its mechanical and electrical components.',
    completionCriteria:
      'Submit the project and explain the calculations and diagrams to the trainer; trainer reviews participation and provides feedback before sign-off.',
  },
  {
    slug: 'plc-programming-fundamentals',
    title: 'PLC Programming Fundamentals',
    summary:
      'Learn PLC inputs, outputs, ladder logic and systematic troubleshooting using simulated industrial control tasks.',
    competencyCode: '1-COMP-2',
    careerTitle: 'PLC Programmer',
    durationHours: 8,
    outcomes: [
      'Translate a simple control requirement into an input/output list.',
      'Build and test ladder logic with timers and counters.',
      'Document faults and verify that a simulated sequence meets its requirements.',
    ],
    prerequisites: [
      'Comfort using a computer; basic electrical concepts are helpful.',
      'No prior assessment or completed qualification required.',
    ],
    equipment: [
      'Computer capable of running a trainer-approved PLC simulator.',
      'Simulator installation instructions supplied before the session; physical PLC hardware is not required.',
    ],
    modules: [
      {
        title: 'PLCs and control requirements',
        topics: ['Scan cycle', 'Digital inputs and outputs', 'Input/output mapping'],
        activity: 'Map the inputs and outputs for a simulated sorting conveyor.',
      },
      {
        title: 'Ladder logic basics',
        topics: ['Contacts and coils', 'Start/stop logic', 'Basic interlocks'],
        activity: 'Build and test a simulated motor start/stop sequence.',
      },
      {
        title: 'Sequences, timers and counters',
        topics: ['Time delays', 'Counting events', 'Sequence states'],
        activity: 'Extend the simulation with a timed stop and a batch counter.',
      },
      {
        title: 'Testing and troubleshooting',
        topics: ['Test cases', 'Fault isolation', 'Documenting changes'],
        activity: 'Run a test checklist and diagnose injected simulation faults.',
      },
    ],
    practicalProject:
      'Deliver a simulated sorting-conveyor program, input/output map and test log demonstrating the requested sequence and fault handling.',
    completionCriteria:
      'Demonstrate the simulation and explain its logic to the trainer. This course does not authorize work on live industrial equipment.',
  },
  {
    slug: 'python-for-industrial-applications',
    title: 'Python for Industrial Applications',
    summary:
      'Use beginner Python to process sample sensor readings, detect simple exceptions and produce a repeatable operational report.',
    competencyCode: '2-COMP-2',
    careerTitle: 'Industrial Software Engineer',
    durationHours: 8,
    outcomes: [
      'Write small Python programs using functions, loops and conditions.',
      'Read and validate sample sensor data from CSV files.',
      'Produce a documented report and test the program against invalid inputs.',
    ],
    prerequisites: [
      'Basic computer and spreadsheet familiarity; no programming experience required.',
      'No prior assessment or completed qualification required.',
    ],
    equipment: [
      'Computer with a supported Python installation and text editor.',
      'Sample datasets supplied by the trainer.',
    ],
    modules: [
      {
        title: 'Python foundations',
        topics: ['Variables and data types', 'Conditions and loops'],
        activity: 'Write a program that flags sample readings outside a stated range.',
      },
      {
        title: 'Reusable programs',
        topics: ['Functions', 'Lists and dictionaries', 'Readable code'],
        activity: 'Organize the reading checks into small reusable functions.',
      },
      {
        title: 'Working with operational data',
        topics: ['CSV files', 'Missing and invalid readings', 'Simple summaries'],
        activity: 'Load a sample dataset and calculate a daily summary.',
      },
      {
        title: 'Testing and communication',
        topics: ['Expected results', 'Error handling', 'Explaining limitations'],
        activity: 'Test malformed data and write clear instructions for running the program.',
      },
    ],
    practicalProject:
      'Create a Python CSV reporting tool with a sample dataset, validation checks, test cases and a short README explaining its output and limitations.',
    completionCriteria:
      'Run the tool with valid and invalid sample data and explain the results to the trainer. Use simulated data only; no connection to production control systems is required.',
  },
  {
    slug: 'sensors-and-actuators',
    title: 'Sensors and Actuators in Mechatronics',
    summary:
      'Explore how sensors measure conditions and how actuators produce motion, using diagrams, sample signals and simulated systems.',
    competencyCode: '3-COMP-2',
    careerTitle: 'Mechatronics Engineer',
    durationHours: 6,
    outcomes: [
      'Choose a suitable sensor for a stated measurement task.',
      'Interpret basic digital and analogue signal behaviour.',
      'Explain an actuator control sequence and diagnose common simulated faults.',
    ],
    prerequisites: [
      'Basic electrical concepts are helpful.',
      'No prior assessment or completed qualification required.',
    ],
    equipment: [
      'Computer with internet access and a trainer-approved circuit or control simulator.',
      'Physical equipment is optional and must follow trainer safety instructions.',
    ],
    modules: [
      {
        title: 'Measurement and sensing',
        topics: ['Proximity and position sensing', 'Temperature sensing', 'Selection criteria'],
        activity: 'Compare sensor options for three simulated production tasks.',
      },
      {
        title: 'Understanding signals',
        topics: ['Digital and analogue signals', 'Ranges', 'Noise and calibration concepts'],
        activity: 'Interpret sample readings and identify inconsistent signals.',
      },
      {
        title: 'Actuator behaviour',
        topics: ['Motors and solenoids', 'Drivers and power requirements', 'Control boundaries'],
        activity: 'Draw a block diagram for a simulated sensor-driven actuator.',
      },
      {
        title: 'Troubleshooting the chain',
        topics: ['Input-to-output tracing', 'Wiring and logic faults', 'Recording evidence'],
        activity: 'Diagnose faults in a simulated sensing and motion sequence.',
      },
    ],
    practicalProject:
      'Submit a sensor selection table, system diagram and fault-finding log for a simulated object-detection and sorting task.',
    completionCriteria:
      'Explain design choices and fault evidence in a trainer review. Practical work uses simulation or trainer-supervised low-voltage equipment.',
  },
  {
    slug: 'safety-and-professional-practice',
    title: 'Engineering Safety and Professional Practice',
    summary:
      'Practise identifying hazards, documenting work and communicating engineering decisions through guided scenarios.',
    competencyCode: '3-COMP-3',
    careerTitle: 'Mechatronics Engineer',
    durationHours: 4,
    outcomes: [
      'Identify hazards and explain when to stop and seek qualified supervision.',
      'Prepare a clear task briefing and handover record.',
      'Communicate technical observations and limitations responsibly.',
    ],
    prerequisites: ['Open to beginners; no prior assessment or completed qualification required.'],
    equipment: [
      'Computer with internet access.',
      'Trainer-supplied scenario descriptions and reporting templates.',
    ],
    modules: [
      {
        title: 'Recognizing hazards',
        topics: ['Hazard identification', 'Risk awareness', 'Escalation and supervision'],
        activity:
          'Annotate a simulated workshop scenario with hazards and questions for a supervisor.',
      },
      {
        title: 'Planning work responsibly',
        topics: ['Task boundaries', 'Pre-task briefing', 'Following approved procedures'],
        activity: 'Prepare a briefing that identifies tasks requiring qualified supervision.',
      },
      {
        title: 'Evidence and reporting',
        topics: [
          'Observation versus assumption',
          'Incident and defect reporting',
          'Traceable records',
        ],
        activity: 'Write a factual defect report from a supplied scenario.',
      },
      {
        title: 'Professional communication',
        topics: ['Handover notes', 'Team communication', 'Ethical reporting'],
        activity: 'Present a handover and explain uncertainty without overstating competence.',
      },
    ],
    practicalProject:
      'Create a scenario-based hazard register, task briefing and handover report, then discuss the decisions with the trainer.',
    completionCriteria:
      'Trainer reviews the scenario work and communication. Completion is an introductory learning record, not a statutory safety credential or authorization to perform regulated work.',
  },
];
