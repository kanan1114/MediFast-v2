INSERT INTO categories(name) VALUES
('Fever & Cold'),('Pain Relief'),('First Aid'),('Digestion'),
('Skin Care'),('Vitamins'),('Women''s Health'),('Essentials');

INSERT INTO pharmacies(name,location,latitude,longitude,eta_min,eta_max,delivery_fee,is_open) VALUES
('Campus Chemist','College Campus',30.3567,76.3656,8,10,10,true),
('Health Pharmacy','Main Gate Road',30.3575,76.3670,10,15,15,true),
('City Medical Store','Market Road',30.3548,76.3695,12,18,20,true);

-- Demo passwords for all accounts: Password@123
INSERT INTO users(name,email,phone,password_hash,hostel,role) VALUES
('Demo Student','student@medifast.local','9999999999','$2a$10$8/jgioxXzxY1IcYAk848x.ARd9SB0ovKozkpD30ZhESt.7QC6SvB.','Hostel A','STUDENT'),
('Campus Pharmacist','pharmacy@medifast.local','9999999998', '$2a$10$8/jgioxXzxY1IcYAk848x.ARd9SB0ovKozkpD30ZhESt.7QC6SvB.',NULL,'PHARMACY'),
('Delivery Partner','delivery@medifast.local','9999999997', '$2a$10$8/jgioxXzxY1IcYAk848x.ARd9SB0ovKozkpD30ZhESt.7QC6SvB.',NULL,'DELIVERY'),
('System Admin','admin@medifast.local','9999999996', '$2a$10$8/jgioxXzxY1IcYAk848x.ARd9SB0ovKozkpD30ZhESt.7QC6SvB.',NULL,'ADMIN'),
('Health Pharmacist','pharmacy2@medifast.local','9999999995','$2a$10$8/jgioxXzxY1IcYAk848x.ARd9SB0ovKozkpD30ZhESt.7QC6SvB.',NULL,'PHARMACY'),
('Second Delivery Partner','delivery2@medifast.local','9999999994','$2a$10$8/jgioxXzxY1IcYAk848x.ARd9SB0ovKozkpD30ZhESt.7QC6SvB.',NULL,'DELIVERY');

INSERT INTO medicines(name,price,category_id,description,requires_prescription) VALUES
('Dolo 650',32,2,'Paracetamol tablet for fever and pain relief.',false),
('Paracetamol 500mg',25,2,'Common pain and fever relief medicine.',false),
('ORS Sachet',20,4,'Oral rehydration solution sachet.',false),
('Bandage Pack',45,3,'Adhesive first-aid bandages.',false),
('Antiseptic Solution',85,3,'Antiseptic solution for first aid.',false),
('Vitamin C Tablets',120,6,'Vitamin C supplement.',false),
('Cough Relief Syrup',110,1,'Demo cough relief product.',false),
('Digital Thermometer',180,8,'Digital thermometer for temperature measurement.',false),
('Pain Relief Gel',95,2,'Topical pain relief gel.',false),
('Antacid Tablets',65,4,'Demo antacid product.',false),
('Prescription Medicine A',150,2,'Demo prescription medicine.',true),
('Prescription Medicine B',210,1,'Demo prescription medicine.',true),
('Moisturizer',140,5,'Skin care moisturizer.',false),
('Sanitary Pads',95,7,'Women''s hygiene essential.',false),
('Hand Sanitizer',70,8,'Hand sanitizer.',false),
('Cotton Roll',40,3,'Sterile cotton roll for first aid.',false),
('Electrolyte Drink',60,4,'Electrolyte beverage.',false),
('Multivitamin',220,6,'Demo multivitamin product.',false);

INSERT INTO inventory(pharmacy_id,medicine_id,quantity) 
SELECT p.pharmacy_id,m.medicine_id,
  CASE WHEN m.requires_prescription THEN 10 ELSE 30 END
FROM pharmacies p CROSS JOIN medicines m;

-- Assign a pharmacy identity to the pharmacy demo user.
UPDATE users SET pharmacy_id=1 WHERE email='pharmacy@medifast.local';
UPDATE users SET pharmacy_id=2 WHERE email='pharmacy2@medifast.local';
