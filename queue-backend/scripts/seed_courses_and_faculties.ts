import mongoose from 'mongoose';
import Course from '../src/models/Course';
import Department from '../src/models/Department';
import dotenv from 'dotenv';

dotenv.config();

const faculties = [
  {
    name: 'Arts',
    courses: [
      'Creative Arts',
      'English',
      'European Languages',
      'History and Strategic Studies',
      'Linguistics, African and Asian Studies',
      'Philosophy',
      'Religious Studies'
    ]
  },
  {
    name: 'Business Administration',
    courses: [
      'Actuarial Science',
      'Business Administration',
      'Finance',
      'Industrial Relations and Personnel Management',
      'Insurance'
    ]
  },
  {
    name: 'Education',
    courses: [
      'Adult Education',
      'Arts and Social Sciences Education',
      'Educational Administration',
      'Educational Foundations',
      'Human Kinetics and Health Education',
      'Science and Technology Education'
    ]
  },
  {
    name: 'Engineering',
    courses: [
      'Chemical Engineering',
      'Civil and Environmental Engineering',
      'Computer Engineering',
      'Electrical and Electronics Engineering',
      'Mechanical Engineering',
      'Metallurgical and Materials Engineering',
      'Petroleum and Gas Engineering',
      'Surveying and Geoinformatics',
      'Systems Engineering'
    ]
  },
  {
    name: 'Environmental Sciences',
    courses: [
      'Architecture',
      'Building',
      'Estate Management',
      'Quantity Surveying',
      'Urban and Regional Planning'
    ]
  },
  {
    name: 'Law',
    courses: [
      'Law'
    ]
  },
  {
    name: 'Management Sciences',
    courses: [
      'Accounting',
      'Banking and Finance',
      'Business Administration',
      'Industrial Relations and Personnel Management',
      'Insurance',
      'Management',
      'Marketing'
    ]
  },
  {
    name: 'Pharmacy',
    courses: [
      'Pharmacy'
    ]
  },
  {
    name: 'Science',
    courses: [
      'Biochemistry',
      'Botany',
      'Cell Biology and Genetics',
      'Chemistry',
      'Computer Science',
      'Fisheries',
      'Geology',
      'Geophysics',
      'Marine Sciences',
      'Mathematics',
      'Microbiology',
      'Physics',
      'Zoology'
    ]
  },
  {
    name: 'Social Sciences',
    courses: [
      'Economics',
      'Geography',
      'Mass Communication',
      'Political Science',
      'Psychology',
      'Sociology'
    ]
  },
  {
    name: 'College of Medicine',
    courses: [
      'Biomedical Engineering',
      'Dentistry',
      'Medical Laboratory Science',
      'Medicine and Surgery',
      'Nursing',
      'Physiotherapy',
      'Physiology',
      'Radiography'
    ]
  }
];

async function seed() {
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI || 'mongodb://localhost:27017/qms';
  await mongoose.connect(uri);
  for (const faculty of faculties) {
    for (const course of faculty.courses) {
      await Course.updateOne(
        { name: course },
        { name: course },
        { upsert: true }
      );
    }
    await Department.updateOne(
      { name: faculty.name },
      { name: faculty.name, description: `${faculty.name} Faculty` },
      { upsert: true }
    );
  }
  await mongoose.disconnect();
  console.log('Seeded faculties and courses.');
}

seed();
